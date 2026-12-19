"""Offline UBL 2.1 schema checks for the synthetic G24 batch. No DIAN calls."""
import hashlib
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from lxml import etree as ET

EXPECTED = {"Invoice": 30, "CreditNote": 10, "DebitNote": 10}
NS = "urn:oasis:names:specification:ubl:schema:xsd:"
CBC = "{" + NS + "CommonBasicComponents-2}"


def schemas(archive, root, parser):
    # Only XSD files in the official schema directories, never archive paths.
    with ZipFile(archive) as package:
        size = 0
        for entry in package.infolist():
            parts = Path(entry.filename).parts
            if len(parts) < 3 or parts[-3] != "xsd" or parts[-2] not in ("common", "maindoc"):
                continue
            if not parts[-1].endswith(".xsd"):
                continue
            size += entry.file_size
            if size > 100_000_000:
                raise ValueError("Oversize schema archive")
            target = root / parts[-2] / parts[-1]
            target.parent.mkdir(exist_ok=True)
            with target.open("xb") as out:
                out.write(package.read(entry))
    return {name: ET.XMLSchema(ET.parse(str(root / "maindoc" / f"UBL-{name}-2.1.xsd"), parser))
            for name in EXPECTED}


def validate(batch, rules, parser):
    counts = Counter()
    seen = set()
    for row in batch:
        doc = ET.fromstring(row["xml"].encode(), parser)
        kind = ET.QName(doc).localname
        if kind not in rules or doc.tag != f"{{{NS}{kind}-2}}{kind}":
            raise ValueError("Unexpected UBL document")
        if doc.findtext(CBC + "ProfileExecutionID") != "2":
            raise ValueError("Only habilitación fixtures allowed")
        number = doc.findtext(CBC + "ID")
        if not number or number in seen:
            raise ValueError("Missing or repeated fixture ID")
        seen.add(number)
        rules[kind].assertValid(doc)
        if not counts[kind]:
            # Prove that a mandatory element cannot disappear unnoticed.
            doc.remove(doc.find(CBC + "ID"))
            if rules[kind].validate(doc):
                raise ValueError(f"{kind} missing ID accepted")
        counts[kind] += 1
    if counts != EXPECTED:
        raise ValueError(f"Unexpected batch counts: {counts}")
    print("UBL 2.1 XSD PASS", dict(counts), "3 invalid controls rejected")


if __name__ == "__main__":
    archive = Path(sys.argv[1])
    print("UBL archive SHA256", hashlib.sha256(archive.read_bytes()).hexdigest())
    parser = ET.XMLParser(no_network=True, load_dtd=False, resolve_entities=False)
    data = subprocess.check_output([
        "node", "--input-type=module", "-e",
        "import {offlineDrafts} from './drafts.mjs'; console.log(JSON.stringify(offlineDrafts()))",
    ], cwd=Path(__file__).resolve().parent)
    with TemporaryDirectory() as tmp:
        validate(json.loads(data), schemas(archive, Path(tmp), parser), parser)
