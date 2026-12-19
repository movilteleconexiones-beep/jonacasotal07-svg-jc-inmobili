"""Local-only compatibility check for the RSA signing path. Never upload a P12/PFX."""
import argparse
import getpass
import secrets
import warnings
from datetime import datetime, timezone
from pathlib import Path

from cryptography import x509
from cryptography.exceptions import InvalidSignature, UnsupportedAlgorithm
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.serialization.pkcs12 import load_key_and_certificates


def check(data, password, now):
    if not password:
        raise ValueError("Se necesita una contraseña.")
    try:
        key, cert, _ = load_key_and_certificates(data, password)
    except (ValueError, UnsupportedAlgorithm):
        raise ValueError("Contraseña incorrecta o archivo PKCS#12 incompatible.") from None
    if cert is None or not isinstance(key, rsa.RSAPrivateKey) or key.key_size < 2048:
        raise ValueError("Se requiere un certificado con clave privada RSA de 2048 bits o más.")
    if not cert.not_valid_before_utc <= now <= cert.not_valid_after_utc:
        raise ValueError("Certificado fuera de vigencia.")
    try:
        if cert.extensions.get_extension_for_class(x509.BasicConstraints).value.ca:
            raise ValueError("Se esperaba un certificado de titular.")
    except x509.ExtensionNotFound:
        pass
    try:
        usage = cert.extensions.get_extension_for_class(x509.KeyUsage).value
        if not (usage.digital_signature or usage.content_commitment):
            raise ValueError("El certificado excluye la firma de documentos.")
    except x509.ExtensionNotFound:
        pass
    public = cert.public_key()
    if not isinstance(public, rsa.RSAPublicKey):
        raise ValueError("Certificado incompatible con RSA.")
    sample = b'G24 local certificate check\x00' + secrets.token_bytes(32)
    signature = key.sign(sample, padding.PKCS1v15(), hashes.SHA256())
    try:
        public.verify(signature, sample, padding.PKCS1v15(), hashes.SHA256())
    except InvalidSignature:
        raise ValueError("Firma de prueba inválida.") from None
    return cert.not_valid_after_utc


def main():
    parser = argparse.ArgumentParser(description="Verificación local de firma para INMOJCO")
    parser.add_argument("archivo", type=Path)
    path = parser.parse_args().archivo
    if path.suffix.lower() not in {".p12", ".pfx"}:
        parser.error("Selecciona un archivo .p12 o .pfx.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", getpass.GetPassWarning)
            password = getpass.getpass("Contraseña local del certificado: ").encode()
        expires = check(path.read_bytes(), password, datetime.now(timezone.utc))
    except (getpass.GetPassWarning, EOFError, OSError):
        parser.error("Verifica el archivo y usa una terminal con entrada oculta.")
    except ValueError as exc:
        parser.error(str(exc))
    print("Firma RSA local verificada. Vencimiento UTC", expires.isoformat())
    print("Quedan pendientes titularidad, cadena de confianza, revocación y aceptación DIAN.")


if __name__ == "__main__":
    main()
