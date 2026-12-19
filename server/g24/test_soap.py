"""Synthetic request/response round trips only."""
import base64
import io
import unittest
from uuid import uuid4
from zipfile import ZipFile

from lxml import etree as ET

import qa_soap as api
from qa_xades import batch


def response(operation, payload):
    return f"""<s:Envelope xmlns:s="{api.SOAP}"><s:Body>
    <{operation}Response xmlns="{api.WCF}"><{operation}Result>
    {payload}</{operation}Result></{operation}Response></s:Body></s:Envelope>""".encode()


def receipt(key):
    return response(api.SEND, f'<ZipKey xmlns="{api.UPLOAD}">{key}</ZipKey>')


def status(key, code="00", valid="true"):
    return response(api.STATUS, f"""<DianResponse xmlns="{api.DIAN}">
    <IsValid>{valid}</IsValid><StatusCode>{code}</StatusCode>
    <XmlDocumentKey>{key}</XmlDocumentKey></DianResponse>""")


class SoapQA(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows, _ = batch()

    def test_round_trip(self):
        self.assertEqual(len(self.rows), 50)
        keys = set()
        ns = {"s":api.SOAP, "a":api.WSA, "w":api.WCF}
        for row in self.rows:
            request = api.prepare(row)
            self.assertEqual(request, api.prepare(row))
            doc = ET.fromstring(request)
            self.assertEqual(doc.findtext("s:Header/a:To", namespaces=ns), api.HAB)
            params = doc.find("s:Body/w:SendTestSetAsync", ns)
            self.assertEqual([ET.QName(n).localname for n in params], ["fileName","contentFile","testSetId"])
            self.assertEqual(params[0].text, row["number"]+".zip")
            data = base64.b64decode(params[1].text, validate=True)
            with ZipFile(io.BytesIO(data)) as archive:
                self.assertEqual(archive.namelist(), [row["number"]+".xml"])
                self.assertEqual(archive.read(archive.namelist()[0]), row["xml"].encode())
            tracking = str(uuid4())
            poll = ET.fromstring(api.poll_request(receipt(tracking)))
            self.assertEqual(poll.findtext("s:Body/w:GetStatusZip/w:trackId", namespaces=ns), tracking)
            key = row["uuid"]["value"]
            self.assertEqual(api.classify(status(key), key), "QA_MATCH")
            keys.add(key)
        self.assertEqual(len(keys), 50)

    def test_unconfirmed_or_mismatched(self):
        key = "a"*96
        for code, valid in [("00","false"),("99","true"),("90","false"),("66","false")]:
            self.assertEqual(api.classify(status(key, code, valid), key), "REVIEW")
        with self.assertRaises(ValueError):
            api.classify(status(key), "b"*96)
        with self.assertRaises(ValueError):
            api.classify(receipt(str(uuid4())), key)

    def test_ambiguous_upload(self):
        key = str(uuid4())
        dup = f'<ZipKey xmlns="{api.UPLOAD}">{key}</ZipKey>'
        errors = f'<ErrorMessageList xmlns="{api.UPLOAD}"><error/></ErrorMessageList>'
        for data in (receipt("bad"), response(api.SEND, dup+dup), response(api.SEND, dup+errors),
                     b"<!DOCTYPE x>"+receipt(key),
                     f'<s:Envelope xmlns:s="{api.SOAP}"><s:Body><s:Fault/></s:Body></s:Envelope>'.encode()):
            with self.assertRaises(ValueError):
                api.poll_request(data)

    def test_forbid_production_and_wrong_policy(self):
        row = self.rows[0]
        for source, replacement in (("ProfileExecutionID>2", "ProfileExecutionID>1"),
                                    ("urn:inmojco:g24:qa-only", "other")):
            with self.assertRaises(ValueError):
                api.prepare(dict(row, xml=row["xml"].replace(source, replacement)))


if __name__ == "__main__":
    unittest.main(verbosity=2)
