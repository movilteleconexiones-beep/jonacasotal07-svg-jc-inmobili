"""Local DIAN simulator with a pinned test certificate and signed-part checks."""
import base64
import hashlib
import threading
import unittest
from datetime import datetime
from http.server import BaseHTTPRequestHandler, HTTPServer
from uuid import uuid4

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from lxml import etree as ET

import qa_soap as soap
import qa_ws as ws
from qa_xades import DS, batch, b64
from test_soap import receipt, status


def check(payload, cert, now):
    doc = soap.parse(payload)
    header = soap.one(doc, soap.SOAP, "Header")
    body = soap.one(doc, soap.SOAP, "Body")
    sec = soap.one(header, ws.SE, "Security")
    token = soap.one(sec, ws.SE, "BinarySecurityToken")
    sig = soap.one(sec, DS, "Signature")
    info = soap.one(sig, DS, "SignedInfo")
    link = sig.find(f"{{{DS}}}KeyInfo/{{{ws.SE}}}SecurityTokenReference/{{{ws.SE}}}Reference")
    if (token.text != b64(cert.public_bytes(serialization.Encoding.DER))
            or link.get("URI") != "#" + token.get(ws.ID)):
        raise ValueError("Certificate binding")
    cert.public_key().verify(base64.b64decode(soap.field(sig, DS, "SignatureValue"), validate=True),
                             ws.canonical(info), padding.PKCS1v15(), hashes.SHA256())
    timestamp = soap.one(sec, ws.U, "Timestamp")
    parts = [soap.one(header, soap.WSA, name) for name in ("To", "Action")] + [timestamp, body]
    ids = doc.xpath("//@u:Id", namespaces={"u":ws.U})
    if len(ids) != len(set(ids)) or len(ids) != 5:
        raise ValueError("Ambiguous IDs")
    for target, ref in zip(parts, info.findall(ET.QName(DS, "Reference")), strict=True):
        expected = b64(hashlib.sha256(ws.canonical(target)).digest())
        if ref.get("URI") != "#" + target.get(ws.ID) or soap.field(ref, DS, "DigestValue") != expected:
            raise ValueError("Signed part mismatch")
    start, end = [datetime.fromisoformat(soap.field(timestamp, ws.U, name).replace("Z", "+00:00"))
                  for name in ("Created", "Expires")]
    if end - start != ws.TTL or not start <= now < end:
        raise ValueError("Invalid timestamp")
    return body[0]


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        lab = self.server
        lab.calls += 1
        if self.path != ws.PATH or self.headers.get_content_type() != "application/soap+xml":
            return self.send_error(400)
        op = check(self.rfile.read(int(self.headers["Content-Length"])), lab.cert, ws.utc())
        if lab.redirect:
            self.send_response(307)
            self.send_header("Location", "/unexpected")
            self.end_headers()
            return
        if op.tag == ET.QName(soap.WCF, soap.SEND):
            if soap.field(op, soap.WCF, "fileName") != lab.row["number"] + ".zip":
                return self.send_error(400)
            lab.key = str(uuid4())
            response = receipt(lab.key)
        else:
            if soap.field(op, soap.WCF, "trackId") != lab.key:
                return self.send_error(400)
            response = status(lab.row["uuid"]["value"])
        self.send_response(200)
        self.send_header("Content-Type", "application/soap+xml")
        self.send_header("Content-Length", str(len(response)))
        self.end_headers()
        self.wfile.write(response)


class Contract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows, _ = batch()

    def setUp(self):
        server = self.server = HTTPServer(("127.0.0.1", 0), Handler)
        self.client = ws.LabClient(server.server_port)
        server.cert = self.client.cert
        server.calls = 0
        server.redirect = False
        thread = threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(thread.join)
        self.addCleanup(server.shutdown)

    def test_loopback(self):
        for row in self.rows:
            self.server.row = row
            ack = self.client.post(soap.prepare(row))
            reply = self.client.post(soap.poll_request(ack))
            self.assertEqual(soap.classify(reply, row["uuid"]["value"]), "QA_MATCH")
        self.assertEqual(self.server.calls, 100)

    def test_integrity(self):
        payload = self.client.signed(soap.prepare(self.rows[0]))
        check(payload, self.client.cert, ws.utc())
        with self.assertRaises(ValueError):
            check(payload, self.client.cert, ws.utc() + ws.TTL)
        for ns, tag in [(soap.WSA,"To"), (soap.WSA,"Action"), (ws.U,"Created"),
                        (soap.WCF,"contentFile"), (ws.SE,"BinarySecurityToken")]:
            root = soap.parse(payload)
            root.find(".//{" + ns + "}" + tag).text = "changed"
            with self.assertRaises(ValueError):
                check(ET.tostring(root), self.client.cert, ws.utc())

    def test_no_redirect_or_retry(self):
        self.server.redirect = True
        with self.assertRaises(ValueError):
            self.client.post(soap.prepare(self.rows[0]))
        self.assertEqual(self.server.calls, 1)

    def test_reject_other_destinations_and_sets(self):
        original = soap.prepare(self.rows[0])
        for value in (soap.HAB, soap.TEST_SET):
            with self.assertRaises(ValueError):
                self.client.post(original.replace(value.encode(), b"other"))
        self.assertEqual(self.server.calls, 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
