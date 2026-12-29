#!/usr/bin/env python3
"""Check the provenance of the certificates in src/crawler/eudiTrustStore.ts.

Maintainer tool, not part of the crawl. Run it before changing an anchor and periodically, because a CA can
lose its "granted" status. Chain of evidence:

  Official Journal signer digest -> LOTL signature -> national list signer named in the LOTL
  -> national list signature -> CA listed as qualified and "granted".

Usage:
  python3 -m venv /tmp/trust && /tmp/trust/bin/pip install signxml
  /tmp/trust/bin/python scripts/verify-eudi-trust-anchors.py
"""
import base64
import hashlib
import pathlib
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET

from signxml import XMLVerifier

ROOT = pathlib.Path(__file__).resolve().parent.parent
LOTL_URL = 'https://ec.europa.eu/tools/lotl/eu-lotl.xml'
NS = {'t': 'http://uri.etsi.org/02231/v2#'}
DS = '{http://www.w3.org/2000/09/xmldsig#}'
# Anchor constant in eudiTrustStore.ts -> country whose Trusted List must name it.
ANCHORS = {'DIGITALSIGN_QUALIFIED_CA_G1': 'PT', 'BELGIUM_ROOT_CA4': 'BE'}


def fetch(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (FIDES trust check)'})
    with urllib.request.urlopen(request, timeout=90) as response:
        return response.read()


def der_of(element):
    return base64.b64decode(''.join(element.text.split()))


def pem(der):
    body = base64.b64encode(der).decode()
    lines = [body[i:i + 64] for i in range(0, len(body), 64)]
    return '-----BEGIN CERTIFICATE-----\n' + '\n'.join(lines) + '\n-----END CERTIFICATE-----\n'


def verified_list(data, allowed_signers, label):
    signature = ET.fromstring(data).find(DS + 'Signature')
    signer = der_of(signature.find('.//' + DS + 'X509Certificate'))
    if hashlib.sha256(signer).hexdigest() not in allowed_signers:
        sys.exit(f'FAIL {label}: signer is not an announced certificate')
    XMLVerifier().verify(data, x509_cert=pem(signer), expect_references=True)
    print(f'ok   {label}: signature verified')
    return ET.fromstring(data)


def pointer(lotl, territory, suffix):
    for entry in lotl.iter('{%s}OtherTSLPointer' % NS['t']):
        found = entry.find('.//t:SchemeTerritory', NS)
        location = entry.find('t:TSLLocation', NS).text
        if found is not None and found.text == territory and location.endswith(suffix):
            digests = {hashlib.sha256(der_of(c)).hexdigest() for c in entry.iter('{%s}X509Certificate' % NS['t'])}
            return location, digests
    sys.exit(f'FAIL no LOTL pointer for {territory}')


def main():
    source = (ROOT / 'src/crawler/eudiRegistryEnrichment.ts').read_text()
    block = source[source.index('PINNED_SIGNERS'):]
    official = set(re.findall(r"'([0-9a-f]{64})'", block[:block.index(']);')]))

    store = (ROOT / 'src/crawler/eudiTrustStore.ts').read_text()
    lotl = verified_list(fetch(LOTL_URL), official, 'List of Trusted Lists')
    for constant, country in ANCHORS.items():
        match = re.search(r'const %s = `(.*?)`;' % constant, store, re.S)
        anchor = base64.b64decode(''.join(match.group(1).strip().split('\n')[1:-1]))
        location, signers = pointer(lotl, country, '.xml')
        national = verified_list(fetch(location), signers, f'{country} Trusted List')
        statuses = []
        for service in national.findall('.//t:TSPService/t:ServiceInformation', NS):
            if any(der_of(c) == anchor for c in service.iter('{%s}X509Certificate' % NS['t'])):
                if service.find('t:ServiceTypeIdentifier', NS).text.endswith('/CA/QC'):
                    statuses.append(service.find('t:ServiceStatus', NS).text.rsplit('/', 1)[-1])
        digest = hashlib.sha256(anchor).hexdigest()
        if 'granted' not in statuses:
            sys.exit(f'FAIL {constant} ({digest}): CA/QC status is {statuses or "not listed"}')
        print(f'ok   {constant} ({digest}): CA/QC granted')


if __name__ == '__main__':
    main()
