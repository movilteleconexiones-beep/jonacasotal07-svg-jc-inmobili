"""G24 offline SOAP 1.2 contract rehearsal. No HTTP transport or live credentials."""
import base64
import io
import re
from uuid import UUID
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from lxml import etree as ET

from qa_xades import CBC, DS, XA

SOAP = "http://www.w3.org/2003/05/soap-envelope"
WSA = "http://www.w3.org/2005/08/addressing"
WCF = "http://wcf.dian.colombia"
UPLOAD = "http://schemas.datacontract.org/2004/07/UploadDocumentResponse"
DIAN = "http://schemas.datacontract.org/2004/07/DianResponse"
HAB = "https://vpfe-hab.dian.gov.co/WcfDianCustomerServices.svc"
SEND = "SendTestSetAsync"
STATUS = "GetStatusZip"
TEST_SET = "00000000-0000-4000-8000-000000000001"  # deliberately synthetic


def parse(data):
    if not isinstance(data, bytes) or not 0 < len(data) <= 8_000_000:
        raise ValueError("Invalid QA payload size")
    root = ET.fromstring(data, ET.XMLParser(resolve_entities=False, no_network=True,
                                            load_dtd=False, remove_comments=True))
    if root.getroottree().docinfo.doctype:
        raise ValueError("DTD forbidden")
    return root


def one(parent, ns, name):
    nodes = parent.findall(ET.QName(ns, name))
    if len(nodes) != 1:
        raise ValueError("Missing or duplicate " + name)
    return nodes[0]


def field(parent, ns, name):
    node = one(parent, ns, name)
    if len(node) or not node.text:
        raise ValueError("Expected scalar " + name)
    return node.text.strip()


def guid(value):
    if str(UUID(value)) != value or UUID(value).int == 0:
        raise ValueError("Invalid tracking ID")
    return value


def envelope(operation, fields):
    if operation not in (SEND, STATUS):
        raise ValueError("Unsupported operation")
    root = ET.Element(ET.QName(SOAP, "Envelope"), nsmap={"s": SOAP, "a": WSA, "wcf": WCF})
    header = ET.SubElement(root, ET.QName(SOAP, "Header"))
    for name, value in (("Action", WCF + "/IWcfDianCustomerServices/" + operation), ("To", HAB)):
        node = ET.SubElement(header, ET.QName(WSA, name))
        node.set(ET.QName(SOAP, "mustUnderstand"), "1")
        node.text = value
    body = ET.SubElement(root, ET.QName(SOAP, "Body"))
    request = ET.SubElement(body, ET.QName(WCF, operation))
    for name, value in fields:
        ET.SubElement(request, ET.QName(WCF, name)).text = value
    return ET.tostring(root, encoding="UTF-8", xml_declaration=True)


def prepare(row):
    """One signed fixture per ZIP. Never reserialize a signed XML payload."""
    data = row["xml"].encode("utf-8")
    doc = parse(data)
    number = doc.findtext(CBC + "ID", "")
    if (not re.fullmatch(r"QA[1-9][0-9]?", number)
            or doc.findtext(CBC + "ProfileExecutionID") != "2"
            or doc.findtext(CBC + "Note") != "BORRADOR QA SIN VALIDEZ FISCAL"
            or len(doc.findall(".//{" + DS + "}Signature")) != 1
            or doc.findtext(".//{" + XA + "}Identifier") != "urn:inmojco:g24:qa-only"):
        raise ValueError("Expected signed QA document")
    key = field(doc, CBC[1:-1], "UUID")
    if not re.fullmatch("[a-f0-9]{96}", key) or key != row["uuid"]["value"]:
        raise ValueError("Document key mismatch")
    buf = io.BytesIO()
    with ZipFile(buf, "w") as archive:
        archive.writestr(ZipInfo(number + ".xml"), data, compress_type=ZIP_DEFLATED)
    return envelope(SEND, [("fileName", number + ".zip"),
                           ("contentFile", base64.b64encode(buf.getvalue()).decode("ascii")),
                           ("testSetId", TEST_SET)])


def result(data, operation):
    root = parse(data)
    if root.tag != ET.QName(SOAP, "Envelope"):
        raise ValueError("Expected SOAP 1.2")
    body = one(root, SOAP, "Body")
    if len(body) != 1 or body.find(ET.QName(SOAP, "Fault")) is not None:
        raise ValueError("Ambiguous response or SOAP fault")
    response = one(body, WCF, operation + "Response")
    return one(response, WCF, operation + "Result")


def poll_request(receipt):
    upload = result(receipt, SEND)
    errors = upload.findall(ET.QName(UPLOAD, "ErrorMessageList"))
    if len(errors) > 1 or any(len(e) or (e.text or "").strip() for e in errors):
        raise ValueError("Upload requires review")
    return envelope(STATUS, [("trackId", guid(field(upload, UPLOAD, "ZipKey")))])


def classify(status, expected_key):
    """Fixture labels only. No persistence, automatic resend or license changes."""
    reply = result(status, STATUS)
    if len(reply) != 1:
        raise ValueError("Expected a single document result")
    item = one(reply, DIAN, "DianResponse")
    code = field(item, DIAN, "StatusCode")
    valid = field(item, DIAN, "IsValid")
    if code == "00" and valid == "true":
        if not re.fullmatch("[a-f0-9]{96}", expected_key) or field(item, DIAN, "XmlDocumentKey") != expected_key:
            raise ValueError("Unrelated document")
        return "QA_MATCH"
    return "REVIEW"
