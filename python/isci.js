/* "Sen dene" kutusunun işçisi: okurun yazdığı programı gerçek Python'da (Pyodide: CPython'un WebAssembly hali) çalıştırır.
   Uygulamanın sayfası yalnız "Çalıştır"a ilk basılınca bu dosyayı açar; Python bu klasörden gelir, internete çıkmaz.
   Sayfadan gelen: { no, kod, cevap: [input() yanıtları] }.  Sayfaya giden: { t: 'hazir' | 'kurulamadi' },
   { t: 'yaz', no, tur: 'cikti' | 'hata', m }, { t: 'bitti', no, durum: 'tamam' | 'hata' | 'girdi', soru }.
   Bitmeyen programı sayfa durdurur (işçiyi kapatıp yenisini açar).
   input(): işçi okuru bekleyemez. Yanıtı olmayan input() programı durdurur; sayfa yanıtı alır, program o yanıtla baştan koşar. */
import { loadPyodide } from './pyodide.mjs';

const KUR = `
import builtins, io, linecache, sys, traceback
from time import monotonic as _an

class _Girdi(BaseException):
    pass

class _Yaz(io.TextIOBase):
    def __init__(self, tur):
        self.tur, self.b, self.n, self.k, self.z = tur, [], 0, 0, 0.0
    def writable(self):
        return True
    def write(self, t):
        if not isinstance(t, str):
            raise TypeError('write() argument must be str, not ' + type(t).__name__)
        self.b.append(t); self.n += len(t)
        # ilk yazılanlar hemen gider: program sonra durmasa da ekranda kalırlar. Çok yazan programınki toplu gider
        if self.k < 200 or self.n > 600 or _an() - self.z > .02:
            self.flush()
        return len(t)
    def flush(self):
        if self.b:
            _gonder(self.tur, ''.join(self.b)); self.b, self.n, self.k, self.z = [], 0, self.k + 1, _an()

def _kos(kod, cevap):
    cevap, cikti, hata = list(cevap), _Yaz('cikti'), _Yaz('hata')
    def girdi(soru=''):
        cikti.write(str(soru))
        if not cevap:
            raise _Girdi()
        c = cevap.pop(0)
        cikti.flush(); _gonder('girdi', c)   # okurun yazdığı: kutu onu ayrı renkte gösterir
        cikti.write('\\n')
        return c
    ad, eski = 'mesaj.py', (sys.stdout, sys.stderr, builtins.input)
    linecache.cache[ad] = (len(kod), None, [x + '\\n' for x in kod.split('\\n')], ad)
    sys.stdout, sys.stderr, builtins.input = cikti, hata, girdi
    durum = 'tamam'
    try:
        exec(compile(kod, ad, 'exec'), {'__name__': '__main__', '__builtins__': builtins})
    except _Girdi:
        durum = 'girdi'
    except SystemExit:
        pass
    except SyntaxError as e:
        cikti.flush(); durum = 'hata'
        tb = e.__traceback__.tb_next
        traceback.print_exception(type(e), e, tb, file=hata)
    except BaseException as e:
        cikti.flush(); durum = 'hata'
        traceback.print_exception(type(e), e, e.__traceback__.tb_next, file=hata)
    finally:
        cikti.flush(); hata.flush()
        sys.stdout, sys.stderr, builtins.input = eski
    return durum
`;

/* Standart kitaplığın metinlerinden, Python'un içinden okuyacağı sıkıştırılmamış zip */
function arsiv(dosya) {
  const T = new Uint32Array(256).map((_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? (i >>> 1) ^ 0xEDB88320 : i >>> 1; return i; });
  const crc = (b) => { let c = -1; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const enc = new TextEncoder(), govde = [], dizin = [];
  let yer = 0, boy = 0, say = 0;
  /* zip kayıtlarının alanları: [bayt sayısı, değer] */
  const kayit = (alan) => { const d = new DataView(new ArrayBuffer(alan.reduce((t, a) => t + a[0], 0))); let i = 0; for (const [n, v] of alan) { if (n === 4) d.setUint32(i, v, true); else d.setUint16(i, v, true); i += n; } return d; };
  for (const [ad, metin] of Object.entries(dosya)) {
    const n = enc.encode(ad), b = enc.encode(metin), ortak = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 33], [4, crc(b)], [4, b.length], [4, b.length], [2, n.length], [2, 0]];
    govde.push(kayit([[4, 0x04034B50], ...ortak]), n, b);
    dizin.push(kayit([[4, 0x02014B50], [2, 20], ...ortak, [2, 0], [2, 0], [2, 0], [4, 0], [4, yer]]), n);
    yer += 30 + n.length + b.length; boy += 46 + n.length; say++;
  }
  return new Blob([...govde, ...dizin, kayit([[4, 0x06054B50], [2, 0], [2, 0], [2, say], [2, say], [4, boy], [4, yer], [2, 0]])]);
}

let kos = null, sira = 0;
const hazir = (async () => {
  const kok = new URL('./', import.meta.url).href;
  const r = await fetch(kok + 'kitaplik.json');
  if (!r.ok) throw new Error('kitaplik.json ' + r.status);
  const k = await r.json(), zip = URL.createObjectURL(arsiv(k.dosya));
  const py = await loadPyodide({ indexURL: kok, stdLibURL: zip, lockFileContents: { info: k.info, packages: {} } });
  URL.revokeObjectURL(zip);
  py.globals.set('_gonder', (tur, m) => postMessage({ t: 'yaz', no: sira, tur, m }));
  py.runPython(KUR);
  kos = py.globals.get('_kos');
})();
hazir.then(() => postMessage({ t: 'hazir' }), (e) => postMessage({ t: 'kurulamadi', m: String((e && e.message) || e) }));

onmessage = async (e) => {
  const { no, kod, cevap } = e.data;
  try { await hazir; } catch (x) { return; }
  sira = no;
  postMessage({ t: 'basladi', no });
  let durum = 'hata';
  try { durum = kos(kod, cevap || []); } catch (x) { postMessage({ t: 'yaz', no, tur: 'hata', m: String((x && x.message) || x) }); }
  postMessage({ t: 'bitti', no, durum });
};
