# Generates demo/synthetic_entries.pdf - a SYNTHETIC HY-TEK-style entry list (fake swimmers).
from reportlab.pdfgen import canvas
S=[("Demo, Alex","Male",12,[("525","Boys 10&O 200 Free","2:40.10"),("631","Boys 10&O 100 Free","1:11.50")]),
("Sample, Bella","Female",13,[("104","Girls 10&O 50 Back","44.50"),("208","Girls 10&O 200 Free","2:59.00")]),
("Testa, Chris","Male",14,[("208B","Boys 10&O 200 Free","3:00.00"),("527","Boys 10&O 400 IM","6:35.00"),("101","Boys 10&O 100 Fly","1:20.00")]),
("Twin, Dana","Female",12,[("314","Girls 10&O 100 Back","1:32.00")]),
("Mismatch, Eli","Male",12,[("631","Boys 10&O 100 Free","1:06.00")]),
("Featherstone-Hargreaves, Maximilian-Alexander","Male",12,[("105","Boys 10&O 200 Breast","4:00.00")]),
("Nobody, Zed","Male",11,[("631","Boys 10&O 100 Free","1:40.00"),("525","Boys 10&O 200 Free","3:20.00")])]
c=canvas.Canvas("demo/synthetic_entries.pdf"); c.setFont("Helvetica",9); y=800
def t(x,s):
    global y; c.drawString(x,y,s)
def ln(s,x=30): 
    global y; c.drawString(x,y,s); y-=13
ln("Example SC HY-TEK's MEET MANAGER 8.0 - 01/12/2026 Page 1")
ln("Example SC Demo Winter Meet 2026 - 19/12/2026 to 20/12/2026")
ln("Demo Swimming Club Entries - All Events")
ln("Demo Swimming Club-XX")
for i,(n,g,a,ev) in enumerate(S,1):
    ln(f" {i} {n} - {g} - Age: {a} - Ind/Rel: {len(ev)} / 0")
    for k in range(0,len(ev),2):
        for j,(e,d,tm) in enumerate(ev[k:k+2]):
            c.drawString(40+j*260,y,"#%s"%e); c.drawString(70+j*260,y,"%s"%d); c.drawString(190+j*260,y,tm)
        y-=13
ln("Demo Swimming Club-XX Total Individual Entries: %d - Total Relays: 0"%sum(len(s[3]) for s in S))
c.save()
