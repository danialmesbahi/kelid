import { describe, expect, it } from 'vitest';
import { readXlsx } from './xlsx';

// یک zip کوچک می‌سازد (یکی فشرده، بقیه بی فشرده‌سازی) تا خواندن هر دو حالت آزموده شود.
async function zip(files: Record<string, string>): Promise<ArrayBuffer> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  let i = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = enc.encode(text);
    const deflate = i++ % 2 === 0;
    const body = deflate ? new Uint8Array(await new Response(new Blob([raw as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()) : raw;
    const n = enc.encode(name);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(8, deflate ? 8 : 0, true);
    local.setUint32(18, body.length, true);
    local.setUint32(22, raw.length, true);
    local.setUint16(26, n.length, true);
    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true);
    dir.setUint16(10, deflate ? 8 : 0, true);
    dir.setUint32(20, body.length, true);
    dir.setUint32(24, raw.length, true);
    dir.setUint16(28, n.length, true);
    dir.setUint32(42, offset, true);
    parts.push(new Uint8Array(local.buffer), n, body);
    central.push(new Uint8Array(dir.buffer), n);
    offset += 30 + n.length + body.length;
  }
  const size = central.reduce((s, b) => s + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, Object.keys(files).length, true);
  end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)] as BlobPart[]).arrayBuffer();
}

describe('readXlsx', () => {
  it('reads the first sheet: shared, inline and number cells, gaps kept', async () => {
    const file = await zip({
      'xl/workbook.xml': '<workbook><sheets><sheet name="فایل‌ها" sheetId="1" r:id="rId3"/><sheet name="دوم" sheetId="2" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId3" Target="worksheets/sheet2.xml"/></Relationships>',
      'xl/sharedStrings.xml': '<sst><si><t>محله</t></si><si><r><t>متر</t></r><r><t xml:space="preserve">اژ</t></r></si><si><t>ونک &amp; ملاصدرا</t></si></sst>',
      'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>اشتباه</t></is></c></row></sheetData></worksheet>',
      'xl/worksheets/sheet2.xml':
        '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="3"><c r="A3" t="s"><v>2</v></c><c r="B3"/><c r="C3"><v>120</v></c><c r="D3" t="inlineStr"><is><t>دو خواب</t></is></c></row></sheetData></worksheet>',
    });
    expect(await readXlsx(file)).toEqual([['محله', '', 'متراژ'], [], ['ونک & ملاصدرا', '', '120', 'دو خواب']]);
  });

  it('rejects files that are not xlsx', async () => {
    await expect(readXlsx(new TextEncoder().encode('a,b\n1,2').buffer as ArrayBuffer)).rejects.toThrow();
  });
});
