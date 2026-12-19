"""Offline XAdES-EPES fixture exercise. Test policy and ephemeral self-signed cert only."""
import base64
import hashlib
import json
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from lxml import etree as ET

from validate_ubl import CBC, NS, schemas, validate

DS = "http://www.w3.org/2000/09/xmldsig#"
XA = "http://uri.etsi.org/01903/v1.3.2#"
EXT = NS + "CommonExtensionComponents-2"
C14N = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315"
SHA = "http://www.w3.org/2001/04/xmlenc#sha256"
POLICY = b"INMOJCO G24 offline test only - no fiscal validity"
PARSER = ET.XMLParser(no_network=True, load_dtd=False, resolve_entities=False)


def temporary_identity(now):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, "G24 TEST ONLY")])
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
            .public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(now - timedelta(minutes=1))
            .not_valid_after(now + timedelta(hours=1))
            .sign(key, hashes.SHA256()))
    return key, cert


def child(parent, ns, tag, text=None, **attrs):
    element = ET.SubElement(parent, ET.QName(ns, tag), **attrs)
    element.text = text
    return element


def canonical(element):
    return ET.tostring(element, method="c14n", exclusive=False, with_comments=False)


def b64(data):
    return base64.b64encode(data).decode("ascii")


def digest(parent, data):
    child(parent, DS, "DigestMethod", Algorithm=SHA)
    child(parent, DS, "DigestValue", b64(hashlib.sha256(data).digest()))


def properties(sig, cert, now):
    obj = child(sig, DS, "Object")
    qp = child(obj, XA, "QualifyingProperties", Target="#" + sig.get("Id"))
    props = child(qp, XA, "SignedProperties", Id=sig.get("Id") + "-props")
    details = child(props, XA, "SignedSignatureProperties")
    child(details, XA, "SigningTime", now.isoformat(timespec="seconds"))
    signing = child(child(details, XA, "SigningCertificate"), XA, "Cert")
    digest(child(signing, XA, "CertDigest"), cert.public_bytes(serialization.Encoding.DER))
    issuer = child(signing, XA, "IssuerSerial")
    child(issuer, DS, "X509IssuerName", cert.issuer.rfc4514_string())
    child(issuer, DS, "X509SerialNumber", str(cert.serial_number))
    policy = child(child(details, XA, "SignaturePolicyIdentifier"), XA, "SignaturePolicyId")
    child(child(policy, XA, "SigPolicyId"), XA, "Identifier", "urn:inmojco:g24:qa-only")
    digest(child(policy, XA, "SigPolicyHash"), POLICY)
    roles = child(child(details, XA, "SignerRole"), XA, "ClaimedRoles")
    child(roles, XA, "ClaimedRole", "supplier")
    return props


def sign_fixture(xml, key, cert, now):
    doc = ET.fromstring(xml.encode(), PARSER)
    if (doc.findtext(CBC + "ProfileExecutionID") != "2"
            or doc.findtext(CBC + "Note") != "BORRADOR QA SIN VALIDEZ FISCAL"
            or not doc.findtext(CBC + "ID", "").startswith("QA")
            or doc.find(f"{{{EXT}}}UBLExtensions") is not None):
        raise ValueError("Only unsigned G24 habilitación fixtures")
    ext = ET.Element(ET.QName(EXT, "UBLExtensions"), nsmap={"ext": EXT})
    doc.insert(0, ext)
    content = child(child(ext, EXT, "UBLExtension"), EXT, "ExtensionContent")
    unsigned = canonical(doc)
    sid = "sig-" + uuid4().hex
    sig = ET.SubElement(content, ET.QName(DS, "Signature"), Id=sid,
                        nsmap={"ds": DS, "xades": XA})
    info = child(sig, DS, "SignedInfo")
    child(info, DS, "CanonicalizationMethod", Algorithm=C14N)
    child(info, DS, "SignatureMethod", Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256")
    value = child(sig, DS, "SignatureValue", Id=sid + "-value")
    ki = child(sig, DS, "KeyInfo", Id=sid + "-key")
    child(child(ki, DS, "X509Data"), DS, "X509Certificate",
          b64(cert.public_bytes(serialization.Encoding.DER)))
    props = properties(sig, cert, now)
    ref = child(info, DS, "Reference", Id=sid + "-doc", URI="")
    child(child(ref, DS, "Transforms"), DS, "Transform", Algorithm=DS + "enveloped-signature")
    digest(ref, unsigned)
    for target in (ki, props):
        ref = child(info, DS, "Reference", URI="#" + target.get("Id"))
        if target is props:
            ref.set("Type", "http://uri.etsi.org/01903#SignedProperties")
        digest(ref, canonical(target))
    value.text = b64(key.sign(canonical(info), padding.PKCS1v15(), hashes.SHA256()))
    return ET.tostring(doc, encoding="unicode")


def verify_batch(rows, cert, tmp):
    # Independent XMLDSig implementation, pinned to the generated public key.
    public = tmp / "test-public.pem"
    public.write_bytes(cert.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo))
    path = tmp / "qa.xml"
    command = ["xmlsec1", "--verify", "--pubkey-pem", str(public),
               "--enabled-reference-uris", "empty,same-doc",
               "--id-attr:Id", DS + ":KeyInfo", "--id-attr:Id", XA + ":SignedProperties", str(path)]

    def check(xml, expected):
        path.write_text(xml, encoding="utf-8")
        result = subprocess.run(command, capture_output=True, timeout=10)
        if (result.returncode == 0) != expected:
            raise RuntimeError("Unexpected xmlsec1 result " + result.stderr.decode()[:800])

    for row in rows:
        check(row["xml"], True)
    for idx in (0, 30, 40):
        for tag in (CBC + "ID", f"{{{XA}}}ClaimedRole", f"{{{DS}}}KeyInfo"):
            root = ET.fromstring(rows[idx]["xml"].encode(), PARSER)
            target = root.find(".//" + tag)
            if tag.endswith("KeyInfo"):
                target.set("qa", "changed")
            else:
                target.text = "changed"
            check(ET.tostring(root, encoding="unicode"), False)
    print("XMLDSig PASS: 50 signatures verified, 9 altered fixtures rejected")


def batch():
    data = subprocess.check_output([
        "node", "--input-type=module", "-e",
        "import {offlineDrafts} from './drafts.mjs'; console.log(JSON.stringify(offlineDrafts()))",
    ], cwd=Path(__file__).resolve().parent)
    rows = json.loads(data)
    now = datetime.now(timezone(timedelta(hours=-5)))
    key, cert = temporary_identity(now)
    for row in rows:
        row["xml"] = sign_fixture(row["xml"], key, cert, now)
    return rows, cert


if __name__ == "__main__":
    rows, cert = batch()
    with TemporaryDirectory() as directory:
        tmp = Path(directory)
        validate(rows, schemas(Path(sys.argv[1]), tmp, PARSER), PARSER)
        verify_batch(rows, cert, tmp)
