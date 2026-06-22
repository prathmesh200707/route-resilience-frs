"""Quick integration test: verify DeepLabV3+ + LSD fallback works for all images."""
import base64, urllib.request, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

API = 'http://localhost:8000/api/predict-road-base64'
IMG_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data', 'images')

print('=== Auto mode ===')
for name in sorted(os.listdir(IMG_DIR)):
    if not name.endswith('.png'):
        continue
    with open(os.path.join(IMG_DIR, name), 'rb') as f:
        b64 = base64.b64encode(f.read()).decode()
    req = urllib.request.Request(
        API,
        data=json.dumps({'image': b64, 'threshold_mode': 'auto'}).encode(),
        headers={'Content-Type': 'application/json'}
    )
    resp = json.loads(urllib.request.urlopen(req).read())
    print('{}: cov={}% method={} breaks={}'.format(
        name, resp['road_coverage_percentage'],
        resp.get('detection_method', '?'),
        resp['breaks_count']))

print()
print('=== Manual mode (threshold=0.5) ===')
for name in sorted(os.listdir(IMG_DIR)):
    if not name.endswith('.png'):
        continue
    with open(os.path.join(IMG_DIR, name), 'rb') as f:
        b64 = base64.b64encode(f.read()).decode()
    req = urllib.request.Request(
        API,
        data=json.dumps({'image': b64, 'threshold': 0.5, 'threshold_mode': 'manual'}).encode(),
        headers={'Content-Type': 'application/json'}
    )
    resp = json.loads(urllib.request.urlopen(req).read())
    print('{}: cov={}% method={} breaks={}'.format(
        name, resp['road_coverage_percentage'],
        resp.get('detection_method', '?'),
        resp['breaks_count']))
