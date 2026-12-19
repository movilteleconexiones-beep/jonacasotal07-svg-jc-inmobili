"""Ephemeral fixtures only, never read real certificate files from CI."""
import secrets
import unittest
from datetime import datetime, timedelta, timezone

from cryptography.hazmat.primitives.serialization import BestAvailableEncryption, pkcs12

from check_certificate import check
from qa_xades import temporary_identity


class CertificateTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.now = datetime.now(timezone.utc)
        cls.password = secrets.token_hex(20).encode()
        cls.key, cls.cert = temporary_identity(cls.now)
        cls.bundle = pkcs12.serialize_key_and_certificates(
            b"test", cls.key, cls.cert, None, BestAvailableEncryption(cls.password))

    def test_signature(self):
        self.assertEqual(check(self.bundle, self.password, self.now), self.cert.not_valid_after_utc)

    def test_wrong_password(self):
        with self.assertRaisesRegex(ValueError, "incorrecta"):
            check(self.bundle, b"wrong", self.now)

    def test_no_key(self):
        data = pkcs12.serialize_key_and_certificates(
            None, None, None, [self.cert], BestAvailableEncryption(self.password))
        with self.assertRaisesRegex(ValueError, "clave privada"):
            check(data, self.password, self.now)

    def test_expired(self):
        with self.assertRaisesRegex(ValueError, "vigencia"):
            check(self.bundle, self.password, self.now + timedelta(days=1))

    def test_not_yet_valid(self):
        with self.assertRaisesRegex(ValueError, "vigencia"):
            check(self.bundle, self.password, self.now - timedelta(days=1))


if __name__ == "__main__":
    unittest.main(verbosity=2)
