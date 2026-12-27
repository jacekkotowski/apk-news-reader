"""The APK in dist/ must be this source: every file inside it equals the one just built (signatures aside)."""
import sys, zipfile
a, b = (zipfile.ZipFile(p) for p in sys.argv[1:3])
names = lambda z: {n for n in z.namelist() if not n.startswith('META-INF/')}
bad = sorted(names(a) ^ names(b)) + sorted(n for n in names(a) & names(b) if a.read(n) != b.read(n))
if bad: sys.exit('Different from the source: ' + ', '.join(bad))
print(len(names(a)), 'files, all the same')
