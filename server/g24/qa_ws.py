"""Loopback-only SOAP client. Ephemeral QA credentials, no DIAN network route."""
from datetime import datetime, timedelta, timezone
from http.client import HTTPConnection
from uuid import uuid4

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from lxml import etree as ET

import qa_soap as soap
from qa_xades import DS, b64, child, digest, temporary_identity

BASE = "http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-"
SE = BASE + "wssecurity-secext-1.0.xsd"
U = BASE + "wssecurity-utility-1.0.xsd"
X509 = BASE + "x509-token-profile-1.0#X509v3"
ENC = BASE + "soap-message-security-1.0#Base64Binary"
EXC = "http://www.w3.org/2001/10/xml-exc-c14n#"
RSA = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"
ID = ET.QName(U, "Id")
PATH = "/WcfDianCustomerServices.svc"
TTL = timedelta(seconds=60)


def utc():
    return datetime.now(timezone.utc)


def stamp(value):
    return value.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def canonical(node):
    return ET.tostring(node, method="c14n", exclusive=True, with_comments=False)


def identify(element):
    identifier = "id-" + uuid4().hex
    element.set(ID, identifier)
    return "#" + identifier


class LabClient:
    def __init__(self, port):
        if type(port) is not int or not 1 <= port <= 65535:
            raise ValueError("Expected local port")
        self.port = port
        self._key, self.cert = temporary_identity(utc())

    def signed(self, data):
        root = soap.parse(data)
        header = soap.one(root, soap.SOAP, "Header")
        body = soap.one(root, soap.SOAP, "Body")
        to = soap.one(header, soap.WSA, "To")
        action = soap.one(header, soap.WSA, "Action")
        if (root.tag != ET.QName(soap.SOAP, "Envelope") or len(header) != 2
                or to.text != soap.HAB or len(body) != 1):
            raise ValueError("Unexpected SOAP envelope")
        operation = ET.QName(body[0]).localname
        if (operation not in (soap.SEND, soap.STATUS)
                or body[0].tag != ET.QName(soap.WCF, operation)
                or action.text != soap.WCF + "/IWcfDianCustomerServices/" + operation):
            raise ValueError("Unsupported SOAP operation")
        if operation == soap.SEND and soap.field(body[0], soap.WCF, "testSetId") != soap.TEST_SET:
            raise ValueError("Synthetic test set only")
        if operation == soap.STATUS:
            soap.guid(soap.field(body[0], soap.WCF, "trackId"))
        security = ET.SubElement(header, ET.QName(SE, "Security"),
                                 nsmap={"wsse": SE, "wsu": U, "ds": DS})
        security.set(ET.QName(soap.SOAP, "mustUnderstand"), "1")
        moment = utc()
        timestamp = child(security, U, "Timestamp")
        child(timestamp, U, "Created", stamp(moment))
        child(timestamp, U, "Expires", stamp(moment + TTL))
        token = child(security, SE, "BinarySecurityToken",
                      b64(self.cert.public_bytes(serialization.Encoding.DER)),
                      ValueType=X509, EncodingType=ENC)
        token_uri = identify(token)
        signature = child(security, DS, "Signature")
        info = child(signature, DS, "SignedInfo")
        child(info, DS, "CanonicalizationMethod", Algorithm=EXC)
        child(info, DS, "SignatureMethod", Algorithm=RSA)
        # QA also binds action, timestamp and body. WCF interoperability is pending.
        for target in (to, action, timestamp, body):
            ref = child(info, DS, "Reference", URI=identify(target))
            child(child(ref, DS, "Transforms"), DS, "Transform", Algorithm=EXC)
            digest(ref, canonical(target))
        raw = self._key.sign(canonical(info), padding.PKCS1v15(), hashes.SHA256())
        child(signature, DS, "SignatureValue", b64(raw))
        link = child(child(signature, DS, "KeyInfo"), SE, "SecurityTokenReference")
        child(link, SE, "Reference", URI=token_uri, ValueType=X509)
        return ET.tostring(root, encoding="UTF-8", xml_declaration=True)

    def post(self, data):
        # No proxies, redirects or retries. A lost receipt requires reconciliation.
        payload = self.signed(data)
        connection = HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            connection.request("POST", PATH, payload,
                               {"Content-Type": "application/soap+xml; charset=utf-8"})
            response = connection.getresponse()
            if response.status != 200 or response.headers.get_content_type() != "application/soap+xml":
                raise ValueError("SOAP transport requires review")
            result = response.read(8_000_001)
            if len(result) > 8_000_000:
                raise ValueError("Oversized response")
            return result
        finally:
            connection.close()
