/* 极简 .xlsx 生成（无依赖）：4 个工作表、表头加粗、金额数值格式 */
(function (root) {
  'use strict';
  var GZ = root.GZ = root.GZ || {};

  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function utf8(s) { return new TextEncoder().encode(s); }
  function u16(n) { return [n & 255, (n >> 8) & 255]; }
  function u32(n) { return [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255]; }

  function zip(files) {
    var locals = [], centrals = [], offset = 0;
    files.forEach(function (f) {
      var name = utf8(f.name), data = typeof f.data === 'string' ? utf8(f.data) : f.data;
      var crc = crc32(data);
      var lh = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0),
        u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
      locals.push({ head: new Uint8Array(lh), name: name, data: data });
      var ch = [].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0),
        u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0),
        u32(0), u32(offset));
      centrals.push({ head: new Uint8Array(ch), name: name });
      offset += lh.length + name.length + data.length;
    });
    var centralStart = offset, centralSize = 0;
    centrals.forEach(function (c) { centralSize += c.head.length + c.name.length; });
    var end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length),
      u32(centralSize), u32(centralStart), u16(0)));
    var total = centralStart + centralSize + end.length;
    var out = new Uint8Array(total), p = 0;
    function put(bytes) { out.set(bytes, p); p += bytes.length; }
    locals.forEach(function (l) { put(l.head); put(l.name); put(l.data); });
    centrals.forEach(function (c) { put(c.head); put(c.name); });
    put(end);
    return out;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function colName(i) {
    var s = '';
    i++;
    while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }
  function sheetXml(rows, widths) {
    var cols = widths && widths.length
      ? widths.map(function (w, i) {
        return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>';
      }).join('')
      : '<col min="1" max="1" width="14" customWidth="1"/><col min="2" max="2" width="18" customWidth="1"/>' +
        '<col min="3" max="3" width="20" customWidth="1"/><col min="4" max="9" width="16" customWidth="1"/>';
    var xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<cols>' + cols + '</cols>' +
      '<sheetData>';
    rows.forEach(function (row, ri) {
      xml += '<row r="' + (ri + 1) + '">';
      row.forEach(function (cell, ci) {
        var ref = colName(ci) + (ri + 1);
        var isNum = typeof cell === 'number';
        /* 表头只吃字体样式，数字列吃金额格式；同一单元格不能写两个 s 属性 */
        var style = ri === 0 ? ' s="1"' : (isNum ? ' s="2"' : '');
        xml += '<c r="' + ref + '"' + (isNum ? '' : ' t="inlineStr"') + style + '>' +
          (isNum ? '<v>' + cell + '</v>' : '<is><t xml:space="preserve">' + esc(cell) + '</t></is>') + '</c>';
      });
      xml += '</row>';
    });
    return xml + '</sheetData></worksheet>';
  }

  /* ── 读取 .xlsx（无依赖） ───────────────────────────────
     只取一个工作表的单元格文本。支持 stored / deflate 两种压缩方式、
     共享字符串、内联字符串、布尔与数字；日期序列号交给上层按列判断。
     ZIP64、加密工作簿一律给出中文错误，不静默返回空表。 */
  function u16at(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32at(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

  var LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  var LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  var DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  var DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  var CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

  function inflateRaw(src) {
    var pos = 0, bitBuf = 0, bitCnt = 0;
    var out = new Uint8Array(Math.max(src.length * 5, 8192)), op = 0;
    function grow(n) {
      if (op + n <= out.length) return;
      var next = new Uint8Array(Math.max(out.length * 2, op + n + 1024));
      next.set(out.subarray(0, op));
      out = next;
    }
    function bit() {
      if (bitCnt === 0) {
        if (pos >= src.length) throw new Error('压缩数据提前结束');
        bitBuf = src[pos++]; bitCnt = 8;
      }
      var b = bitBuf & 1; bitBuf >>= 1; bitCnt--;
      return b;
    }
    function bits(n) { var v = 0; for (var i = 0; i < n; i++) v |= bit() << i; return v; }
    function build(lengths) {
      var counts = new Uint16Array(16), offs = new Uint16Array(16), syms = [];
      var i;
      for (i = 0; i < lengths.length; i++) counts[lengths[i]]++;
      counts[0] = 0;
      for (i = 1; i < 16; i++) offs[i] = offs[i - 1] + counts[i - 1];
      for (i = 0; i < lengths.length; i++) if (lengths[i]) syms[offs[lengths[i]]++] = i;
      return { counts: counts, syms: syms };
    }
    function decode(h) {
      var code = 0, first = 0, index = 0;
      for (var len = 1; len <= 15; len++) {
        code |= bit();
        var count = h.counts[len];
        if (code < first + count) return h.syms[index + (code - first)];
        index += count; first = (first + count) << 1; code <<= 1;
      }
      throw new Error('压缩数据损坏（无效编码）');
    }
    var fixedLit = new Uint8Array(288), fixedDist = new Uint8Array(32), i;
    for (i = 0; i < 288; i++) fixedLit[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8;
    for (i = 0; i < 32; i++) fixedDist[i] = 5;

    var last = 0;
    while (!last) {
      last = bit();
      var type = bits(2);
      if (type === 0) {
        bitCnt = 0; bitBuf = 0;
        if (pos + 4 > src.length) throw new Error('压缩数据提前结束');
        var len = src[pos] | (src[pos + 1] << 8), nlen = src[pos + 2] | (src[pos + 3] << 8);
        pos += 4;
        if ((len ^ 0xFFFF) !== nlen) throw new Error('压缩数据校验失败');
        if (pos + len > src.length) throw new Error('压缩数据提前结束');
        grow(len); out.set(src.subarray(pos, pos + len), op);
        op += len; pos += len;
        continue;
      }
      if (type === 3) throw new Error('压缩数据损坏（块类型）');
      var litH, distH;
      if (type === 1) {
        litH = build(fixedLit); distH = build(fixedDist);
      } else {
        var hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4;
        var clen = new Uint8Array(19);
        for (i = 0; i < hclen; i++) clen[CL_ORDER[i]] = bits(3);
        var clh = build(clen), lens = new Uint8Array(hlit + hdist), n = 0;
        while (n < lens.length) {
          var sym = decode(clh);
          if (sym < 16) { lens[n++] = sym; continue; }
          var rep = 0, val = 0;
          if (sym === 16) { if (!n) throw new Error('压缩数据损坏（重复码）'); val = lens[n - 1]; rep = 3 + bits(2); }
          else if (sym === 17) rep = 3 + bits(3);
          else rep = 11 + bits(7);
          while (rep-- > 0 && n < lens.length) lens[n++] = val;
        }
        litH = build(lens.subarray(0, hlit)); distH = build(lens.subarray(hlit));
      }
      for (;;) {
        var s = decode(litH);
        if (s < 256) { grow(1); out[op++] = s; continue; }
        if (s === 256) break;
        s -= 257;
        if (s >= 29) throw new Error('压缩数据损坏（长度码）');
        var copy = LEN_BASE[s] + (LEN_EXTRA[s] ? bits(LEN_EXTRA[s]) : 0);
        var ds = decode(distH);
        if (ds >= 30) throw new Error('压缩数据损坏（距离码）');
        var dist = DIST_BASE[ds] + (DIST_EXTRA[ds] ? bits(DIST_EXTRA[ds]) : 0);
        if (dist > op) throw new Error('压缩数据损坏（距离越界）');
        grow(copy);
        for (var k = 0; k < copy; k++) { out[op] = out[op - dist]; op++; }
      }
    }
    return out.subarray(0, op);
  }

  function unzip(bytes) {
    var eocd = -1, floor = Math.max(0, bytes.length - 66000);
    for (var i = bytes.length - 22; i >= floor; i--) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('不是有效的 xlsx 文件（找不到压缩目录），请确认文件是 .xlsx 且未加密');
    var count = u16at(bytes, eocd + 10), p = u32at(bytes, eocd + 16);
    if (p === 0xFFFFFFFF) throw new Error('这个 xlsx 是 ZIP64 格式，暂不支持；请用 Excel 另存为，或改用 CSV 模板');
    var files = {}, dec = new TextDecoder('utf-8');
    for (var k = 0; k < count; k++) {
      if (p + 46 > bytes.length || u32at(bytes, p) !== 0x02014b50) break;
      var method = u16at(bytes, p + 10);
      var compSize = u32at(bytes, p + 20);
      var nameLen = u16at(bytes, p + 28), extraLen = u16at(bytes, p + 30), cmtLen = u16at(bytes, p + 32);
      var localOff = u32at(bytes, p + 42);
      var name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
      p += 46 + nameLen + extraLen + cmtLen;
      if (!compSize) { files[name] = new Uint8Array(0); continue; }
      var lo = localOff;
      var start = lo + 30 + u16at(bytes, lo + 26) + u16at(bytes, lo + 28);
      if (start + compSize > bytes.length) continue;
      var raw = bytes.subarray(start, start + compSize);
      if (method === 0) files[name] = raw;
      else if (method === 8) files[name] = inflateRaw(raw);
      else throw new Error('xlsx 使用了不支持的压缩方式（method ' + method + '）');
    }
    return files;
  }

  function unesc(s) {
    return String(s).replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, function (m, e) {
      if (e === 'lt') return '<';
      if (e === 'gt') return '>';
      if (e === 'amp') return '&';
      if (e === 'quot') return '"';
      if (e === 'apos') return "'";
      if (e.charAt(0) === '#') {
        var code = e.charAt(1) === 'x' || e.charAt(1) === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return isNaN(code) ? m : String.fromCharCode(code);
      }
      return m;
    });
  }
  function joinT(xml) {
    var out = '', re = /<t\b[^>]*>([\s\S]*?)<\/t>/g, m;
    while ((m = re.exec(xml))) out += unesc(m[1]);
    return out;
  }
  function colIndex(ref) {
    var n = 0;
    for (var i = 0; i < ref.length; i++) {
      var c = ref.charCodeAt(i);
      if (c < 65 || c > 90) break;
      n = n * 26 + (c - 64);
    }
    return n - 1;
  }
  function parseSheet(xml, ss) {
    var rows = [], rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, m;
    while ((m = rowRe.exec(xml))) {
      var rM = /r="(\d+)"/.exec(m[1]);
      var ri = rM ? parseInt(rM[1], 10) - 1 : rows.length;
      var cells = [], cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, c;
      while ((c = cellRe.exec(m[2] || ''))) {
        var attrs = c[1], inner = c[2] || '';
        var refM = /r="([A-Z]+)\d+"/.exec(attrs);
        var ci = refM ? colIndex(refM[1]) : cells.length;
        var tM = /t="([^"]+)"/.exec(attrs);
        var type = tM ? tM[1] : 'n';
        var vM = /<v>([\s\S]*?)<\/v>/.exec(inner);
        var v = '';
        if (type === 'inlineStr') v = joinT(inner);
        else if (type === 's') {
          var idx = vM ? parseInt(unesc(vM[1]), 10) : -1;
          v = ss[idx] != null ? ss[idx] : '';
        } else if (type === 'b') v = vM && unesc(vM[1]) === '1' ? 'TRUE' : 'FALSE';
        else if (type === 'e') v = '';
        else v = vM ? unesc(vM[1]) : '';
        cells[ci] = v;
      }
      rows[ri] = cells;
    }
    for (var i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
    return rows;
  }

  function readBytes(bytes) {
    var zip = unzip(bytes);
    var dec = new TextDecoder('utf-8');
    var wb = zip['xl/workbook.xml'] ? dec.decode(zip['xl/workbook.xml']) : '';
    var rels = zip['xl/_rels/workbook.xml.rels'] ? dec.decode(zip['xl/_rels/workbook.xml.rels']) : '';
    /* 工作表清单：名称 → 目标文件，优先挑名字里带「结算」的表
       关系文件的属性顺序各家不一（Excel 先 Id，WPS 先 Type），逐个元素取属性 */
    var names = [], target = {};
    var ere = /<Relationship\b([^>]*)\/?>/g, em;
    while ((em = ere.exec(rels))) {
      var idM = /\bId="([^"]+)"/.exec(em[1]), tgM = /\bTarget="([^"]+)"/.exec(em[1]);
      if (!idM || !tgM) continue;
      var tg = tgM[1].replace(/^\.\//, '').replace(/^\/+/, '');
      if (tg.indexOf('xl/') === 0) tg = tg.slice(3);
      target[idM[1]] = tg;
    }
    var wre = /<sheet\b([^>]*)\/?>/g, wm;
    while ((wm = wre.exec(wb))) {
      var nmM = /\bname="([^"]*)"/.exec(wm[1]), ridM = /\br:id="([^"]+)"/.exec(wm[1]);
      if (!nmM || !ridM) continue;
      names.push({ name: unesc(nmM[1]), file: 'xl/' + (target[ridM[1]] || '') });
    }
    var pick = null;
    for (var i = 0; i < names.length; i++) if (names[i].name.indexOf('结算') >= 0) { pick = names[i]; break; }
    if (!pick) pick = names[0] || null;
    if (!pick || !zip[pick.file]) throw new Error('xlsx 里没有找到可读的工作表，请用标准模板另存后重试');
    var ssXml = zip['xl/sharedStrings.xml'] ? dec.decode(zip['xl/sharedStrings.xml']) : '';
    var ss = [], ssre = /<si\b[^>]*>([\s\S]*?)<\/si>/g, sm2;
    while ((sm2 = ssre.exec(ssXml))) ss.push(joinT(sm2[1]));
    return { sheet: pick.name, rows: parseSheet(dec.decode(zip[pick.file]), ss) };
  }

  function readCsv(text) {
    text = String(text || '');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    var rows = [], row = [], field = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (q) {
        if (ch === '"') {
          if (text.charAt(i + 1) === '"') { field += '"'; i++; }
          else q = false;
        } else field += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',') { row.push(field); field = ''; }
      else if (ch === '\r') { /* 换行交给 \n */ }
      else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else field += ch;
    }
    if (field.length || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  GZ.xlsx = {
    build: function (sheets) {
      var files = [];
      var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>';
      sheets.forEach(function (s, i) {
        ct += '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
      });
      ct += '</Types>';
      files.push({ name: '[Content_Types].xml', data: ct });
      files.push({ name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>' });

      var wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>';
      sheets.forEach(function (s, i) {
        wb += '<sheet name="' + esc(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>';
      });
      wb += '</sheets></workbook>';
      files.push({ name: 'xl/workbook.xml', data: wb });

      var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
      sheets.forEach(function (s, i) {
        rels += '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>';
      });
      rels += '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
      files.push({ name: 'xl/_rels/workbook.xml.rels', data: rels });

      files.push({ name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2"><font><sz val="11"/><name val="Microsoft YaHei"/></font><font><b/><sz val="11"/><name val="Microsoft YaHei"/></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
        '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
        '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
        '</styleSheet>' });

      sheets.forEach(function (s, i) {
        files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: sheetXml(s.rows, s.widths) });
      });
      return zip(files);
    },
    /* 读取：bytes 为 .xlsx 的 ArrayBuffer / Uint8Array，返回 { sheet, rows } */
    read: function (input) {
      var bytes = input instanceof Uint8Array ? input : new Uint8Array(input || []);
      return readBytes(bytes);
    },
    readCsv: function (text) { return readCsv(text); }
  };
})(window);
