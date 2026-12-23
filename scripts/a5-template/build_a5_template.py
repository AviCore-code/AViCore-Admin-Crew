import re, sys, shutil, zipfile, os
src, out = sys.argv[1], sys.argv[2]
z = zipfile.ZipFile(src)
doc = z.read('word/document.xml').decode('utf8')
head = doc[:doc.index('<w:body>') + len('<w:body>')]
sect = doc[doc.index('<w:sectPr'):doc.index('</w:body>')]

F = '<w:rFonts w:ascii="Angsana New" w:hAnsi="Angsana New" w:cs="Angsana New" w:hint="cs"/>'
def rpr(sz=28, b=False, i=False, u=False):
    return ('<w:rPr>' + F + ('<w:b/><w:bCs/>' if b else '') + ('<w:i/><w:iCs/>' if i else '')
            + (f'<w:u w:val="dotted"/>' if u else '') + f'<w:sz w:val="{sz}"/><w:szCs w:val="{sz}"/><w:lang w:bidi="th-TH"/></w:rPr>')
def esc(t): return t.replace('&','&amp;').replace('<','&lt;').replace('>','&gt;')
def run(t, **k): return f'<w:r>{rpr(**k)}<w:t xml:space="preserve">{esc(t)}</w:t></w:r>'
def tok(name, sz=28): return run(' {{' + name + '}} ', sz=sz, u=True)
def para(runs, jc="left", ind=None, before=0, after=0, sz=28, keep=False):
    ppr = f'<w:pPr>{"<w:keepNext/>" if keep else ""}<w:spacing w:before="{before}" w:after="{after}" w:line="240" w:lineRule="auto"/>'
    if ind: ppr += ind
    ppr += f'<w:jc w:val="{jc}"/>{rpr(sz=sz)}</w:pPr>'
    return f'<w:p>{ppr}{"".join(runs)}</w:p>'
def parts(text, sz=28):
    # "text {{TOKEN}} text" -> runs
    out = []
    for p in re.split(r'(\{\{[A-Z0-9_]+\}\})', text):
        if not p: continue
        m = re.fullmatch(r'\{\{([A-Z0-9_]+)\}\}', p)
        out.append(tok(m.group(1), sz) if m else run(p, sz=sz))
    return out
FIRST = '<w:ind w:firstLine="720"/>'

body = []
body.append(para([run('หนังสือรับรองประสบการณ์การปฏิบัติการบิน', sz=32, b=True)], jc='center'))
body.append(para([run('(สำหรับการขอรับการทดสอบความเชี่ยวชาญ Licence Proficiency Check)', sz=28, i=True)], jc='center', after=60))
body.append(para(parts('วันที่{{DAY}}เดือน{{MONTH}}พ.ศ.{{YEAR_BE}}'), jc='right', after=60))
body.append(para([run('เรื่อง  รับรองประสบการณ์การปฏิบัติการบิน')]))
body.append(para([run('เรียน  ผู้จัดการฝ่ายมาตรฐานสถาบันฝึกอบรมและผู้ประจำหน้าที่ สำนักงานการบินพลเรือนแห่งประเทศไทย')], after=60))
body.append(para(parts('ข้าพเจ้า{{CERT_NAME}}ตำแหน่ง{{CERT_POSITION}}หน่วยงาน{{CERT_DEPT}}ขอรับรองว่า{{PILOT_NAME}}เป็นพนักงานของบริษัท{{COMPANY}}มีคุณสมบัติสำหรับการขอทดสอบความเชี่ยวชาญเพื่อต่ออายุศักยทำการในใบอนุญาตผู้ประจำหน้าที่ ดังนี้'), jc='thaiDistribute', ind=FIRST))
body.append(para(parts('1. ถือใบอนุญาตนักบินประเภท{{LICENCE_TYPE}}เลขที่{{LICENCE}}โดยใบอนุญาตฯ มีอายุถึง{{LICENCE_EXPIRY}}และมีความสามารถทางภาษาระดับ{{ELP_LEVEL}}ที่มีผลใช้บังคับถึง{{ELP_EXPIRY}}โดยมีชั่วโมงบินรวมทั้งหมดกับเครื่องบินแบบ{{TYPE}}จำนวน{{TYPE_TOTAL}}ชั่วโมง และทำการบิน 10 เส้นทางล่าสุด โดยมีรายละเอียด ดังนี้'), jc='thaiDistribute', ind=FIRST, after=60))

# table: widths in twips (total 9360 = page 11906 - margins 1440 - 1106)
W = [700, 1300, 2300, 1300, 1400, 2360]
TS = 26
def cell(w, runs, jc='center', span=1, shade=False, vmerge=None):
    tcpr = f'<w:tcW w:w="{w}" w:type="dxa"/>' + (f'<w:gridSpan w:val="{span}"/>' if span > 1 else '') \
        + (f'<w:vMerge w:val="{vmerge}"/>' if vmerge == 'restart' else ('<w:vMerge/>' if vmerge == 'cont' else '')) \
        + ('<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>' if shade else '') + '<w:vAlign w:val="center"/>'
    return f'<w:tc><w:tcPr>{tcpr}</w:tcPr>{para(runs, jc=jc, sz=TS)}</w:tc>'
def row(cells, h=None, header=False):
    trpr = ('<w:tblHeader/>' if header else '') + (f'<w:trHeight w:val="{h}"/>' if h else '') + '<w:cantSplit/>'
    return f'<w:tr><w:trPr>{trpr}</w:trPr>{"".join(cells)}</w:tr>'
B = 'w:val="single" w:sz="4" w:space="0" w:color="000000"'
tbl = [f'<w:tbl><w:tblPr><w:tblW w:w="{sum(W)}" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders><w:top {B}/><w:left {B}/><w:bottom {B}/><w:right {B}/><w:insideH {B}/><w:insideV {B}/></w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr>',
       '<w:tblGrid>' + ''.join(f'<w:gridCol w:w="{w}"/>' for w in W) + '</w:tblGrid>']
tbl.append(row([cell(sum(W), [run('จำนวนชั่วโมงปฏิบัติการบิน (ชั่วโมง)', sz=TS, b=True)], span=6, shade=True)], header=True))
heads = ['ลำดับ', 'หน้าที่', 'เส้นทางบิน', 'จำนวน (ชั่วโมง)', 'วันที่ทำการบิน', 'เครื่องบิน/เฮลิคอปเตอร์แบบ (Aircraft / Helicopter Model)']
tbl.append(row([cell(w, [run(t, sz=TS, b=True)], shade=True) for w, t in zip(W, heads)], header=True))
for n in range(1, 11):
    vals = [run(str(n), sz=TS)] , [run('{{F%d_ROLE}}' % n, sz=TS)], [run('{{F%d_ROUTE}}' % n, sz=TS)], [run('{{F%d_HOURS}}' % n, sz=TS)], [run('{{F%d_DATE}}' % n, sz=TS)], [run('{{F%d_TYPE}}' % n, sz=TS)]
    tbl.append(row([cell(w, v) for w, v in zip(W, vals)], h=290))
tbl.append('</w:tbl>')
body.append(''.join(tbl))

body.append(para(parts('2. ขอรับรองการไม่เกิดเหตุการณ์อุบัติเหตุหรืออุบัติการณ์รุนแรงในระหว่างการปฏิบัติการบิน'), jc='thaiDistribute', ind=FIRST, before=120))
body.append(para(parts('3. ขอรับรองว่ามีคุณสมบัติครบถ้วนตามที่กำหนดไว้ในกฎหมาย หรือระเบียบ กพท. ที่เกี่ยวข้องกับการขอทดสอบความเชี่ยวชาญเพื่อต่ออายุศักยทำการในใบอนุญาตผู้ประจำหน้าที่ตาม TCAR PEL Part FCL'), jc='thaiDistribute', ind=FIRST))
body.append(para([run('จึงเรียนมาเพื่อทราบ ต่อไปด้วย จะเป็นพระคุณยิ่ง')], ind=FIRST, before=60, keep=True))
SIG = '<w:ind w:left="4320"/>'
body.append(para([run('ขอแสดงความนับถือ')], jc='center', ind=SIG, before=60, after=420, keep=True))
body.append(para(parts('({{CERT_SIG_NAME}})'), jc='center', ind=SIG, keep=True))
body.append(para(parts('ตำแหน่ง{{CERT_POSITION}}'), jc='center', ind=SIG, keep=True))
body.append(para([run('ประทับตราบริษัท:')], jc='center', ind=SIG))

new = head + ''.join(body) + sect + '</w:body></w:document>'
zo = zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED)
for it in z.infolist():
    zo.writestr(it, new.encode('utf8') if it.filename == 'word/document.xml' else z.read(it.filename))
zo.close()
print("ok", len(new))
