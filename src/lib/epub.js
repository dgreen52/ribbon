/*
 * epub.js — turns the open work into a valid EPUB 2 file, entirely in the
 * browser. No libraries: there's a tiny STORE-only ZIP writer at the bottom
 * (EPUB doesn't require DEFLATE, just the right structure and a stored,
 * first-in-archive `mimetype`).
 */
var AO3RC = window.AO3RC || (window.AO3RC = {});

AO3RC.epub = (function () {
  "use strict";

  const enc = new TextEncoder();
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));

  /** Read chapters straight out of the page DOM. */
  function collectChapters() {
    const root = document.querySelector("#chapters");
    const chapterEls = root ? root.querySelectorAll(".chapter") : [];
    const chapters = [];

    const clean = (el) => {
      const clone = el.cloneNode(true);
      clone.querySelectorAll("script, style, .ribbon-ui, .actions").forEach((n) => n.remove());
      // Serialize as XHTML, not HTML: EPUB content must be well-formed XML, so
      // void tags (<br>, <img>, <hr>) need to be self-closed and entities
      // escaped. innerHTML would leave them open and break strict readers.
      try {
        return new XMLSerializer().serializeToString(clone);
      } catch (e) {
        return clone.innerHTML.trim();
      }
    };

    if (chapterEls.length) {
      chapterEls.forEach((ch, i) => {
        const titleEl = ch.querySelector(".chapter.preface .title, h3.title");
        const body = ch.querySelector(".userstuff[role='article'], .userstuff");
        chapters.push({
          title: (titleEl ? titleEl.textContent.trim() : "") || `Chapter ${i + 1}`,
          html: body ? clean(body) : "",
        });
      });
    } else {
      const body = document.querySelector("#workskin .userstuff, #workskin");
      chapters.push({ title: "Text", html: body ? clean(body) : "" });
    }
    return chapters;
  }

  function chapterXhtml(title, bodyHtml) {
    return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml"><head>
<meta charset="utf-8"/><title>${esc(title)}</title>
<link rel="stylesheet" type="text/css" href="style.css"/>
</head><body>
<h2 class="ch-title">${esc(title)}</h2>
${bodyHtml}
</body></html>`;
  }

  const STYLE = `body{font-family:Georgia,'Times New Roman',serif;line-height:1.6;margin:5% 7%;}
h1,h2{font-weight:normal;line-height:1.25;}
.ch-title{border-bottom:1px solid #ccc;padding-bottom:.3em;margin-bottom:1.2em;}
p{margin:0 0 1em;text-indent:0;}`;

  function buildOpf(meta, chapters, uid) {
    const items = chapters
      .map((_, i) => `    <item id="ch${i}" href="ch${i}.xhtml" media-type="application/xhtml+xml"/>`)
      .join("\n");
    const refs = chapters.map((_, i) => `    <itemref idref="ch${i}"/>`).join("\n");
    return `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
    <dc:title>${esc(meta.title)}</dc:title>
    <dc:creator opf:role="aut">${esc(meta.authors.join(", "))}</dc:creator>
    <dc:language>en</dc:language>
    <dc:identifier id="bookid">${esc(uid)}</dc:identifier>
    <dc:source>${esc(meta.url)}</dc:source>
    <dc:publisher>Archive of Our Own (exported via Ribbon)</dc:publisher>
  </metadata>
  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="style.css" media-type="text/css"/>
${items}
  </manifest>
  <spine toc="ncx">
${refs}
  </spine>
</package>`;
  }

  function buildNcx(meta, chapters, uid) {
    const points = chapters
      .map(
        (c, i) => `    <navPoint id="np${i}" playOrder="${i + 1}">
      <navLabel><text>${esc(c.title)}</text></navLabel>
      <content src="ch${i}.xhtml"/>
    </navPoint>`
      )
      .join("\n");
    return `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head><meta name="dtb:uid" content="${esc(uid)}"/></head>
  <docTitle><text>${esc(meta.title)}</text></docTitle>
  <navMap>
${points}
  </navMap>
</ncx>`;
  }

  function safeName(s) {
    return String(s).replace(/[^\w\d-]+/g, "_").replace(/_+/g, "_").slice(0, 60) || "work";
  }

  /** Build the EPUB and hand back a Blob. */
  function build(meta) {
    const chapters = collectChapters();
    const uid = `urn:ribbon:ao3:${meta.id}`;
    const zip = new ZipWriter();

    // mimetype MUST be first and stored uncompressed.
    zip.add("mimetype", "application/epub+zip");
    zip.add(
      "META-INF/container.xml",
      `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`
    );
    zip.add("OEBPS/style.css", STYLE);
    zip.add("OEBPS/content.opf", buildOpf(meta, chapters, uid));
    zip.add("OEBPS/toc.ncx", buildNcx(meta, chapters, uid));
    chapters.forEach((c, i) => zip.add(`OEBPS/ch${i}.xhtml`, chapterXhtml(c.title, c.html)));

    return { blob: zip.finish(), filename: `${safeName(meta.title)}.epub` };
  }

  /** Build and trigger a download. No `downloads` permission needed. */
  function download(meta) {
    const { blob, filename } = build(meta);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return filename;
  }

  /* ---- minimal STORE-only ZIP writer ---------------------------------- */

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function ZipWriter() {
    this.entries = [];
  }
  ZipWriter.prototype.add = function (name, content) {
    const data = typeof content === "string" ? enc.encode(content) : content;
    this.entries.push({ name: enc.encode(name), data, crc: crc32(data) });
  };
  ZipWriter.prototype.finish = function () {
    const chunks = [];
    const central = [];
    let offset = 0;

    const u16 = (v) => new Uint8Array([v & 0xff, (v >>> 8) & 0xff]);
    const u32 = (v) =>
      new Uint8Array([v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]);
    const push = (arr, parts) => parts.forEach((p) => arr.push(p));

    for (const e of this.entries) {
      const local = [];
      push(local, [u32(0x04034b50), u16(20), u16(0), u16(0), u16(0), u16(0)]);
      push(local, [u32(e.crc), u32(e.data.length), u32(e.data.length)]);
      push(local, [u16(e.name.length), u16(0), e.name, e.data]);
      const localBytes = concat(local);
      chunks.push(localBytes);

      const cd = [];
      push(cd, [u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u16(0), u16(0)]);
      push(cd, [u32(e.crc), u32(e.data.length), u32(e.data.length)]);
      push(cd, [u16(e.name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), e.name]);
      central.push(concat(cd));

      offset += localBytes.length;
    }

    const cdBytes = concat(central);
    const eocd = [];
    push(eocd, [u32(0x06054b50), u16(0), u16(0), u16(this.entries.length), u16(this.entries.length)]);
    push(eocd, [u32(cdBytes.length), u32(offset), u16(0)]);

    chunks.push(cdBytes, concat(eocd));
    return new Blob(chunks, { type: "application/epub+zip" });
  };

  function concat(parts) {
    let len = 0;
    for (const p of parts) len += p.length;
    const out = new Uint8Array(len);
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }

  return { build, download, collectChapters };
})();
