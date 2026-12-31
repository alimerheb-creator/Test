# webp pictures (data: addresses, a line each) to jpeg, or png when they're see-through
import base64, io, sys
from PIL import Image
for line in sys.stdin.read().split('\n'):
    if not line: continue
    im = Image.open(io.BytesIO(base64.b64decode(line.split(',', 1)[1])))
    o = io.BytesIO()
    clear = im.mode in ('RGBA', 'LA') and im.convert('RGBA').getextrema()[3][0] < 255
    if clear: im.save(o, 'PNG', optimize=True)
    else: im.convert('RGB').save(o, 'JPEG', quality=88)
    print('data:image/%s;base64,%s' % ('png' if clear else 'jpeg', base64.b64encode(o.getvalue()).decode()))
