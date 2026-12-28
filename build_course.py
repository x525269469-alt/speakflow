"""Repack the personal course after editing courses/coffee.json and increasing version."""
import json
from storage import ROOT, archive, validate_course
f = ROOT / 'courses' / 'coffee.json'
data = validate_course(json.loads(f.read_text(encoding='utf-8-sig')))
f.with_suffix('.zip').write_bytes(archive(data, 'course'))
print(data['version'], [sum((n in v['levels'] for v in data['items'])) for n in range(4)])
