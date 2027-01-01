# Generates demo/synthetic_entries_club_format.pdf - SYNTHETIC "Club accepted entries" style list (fake swimmers, no ages).
from reportlab.pdfgen import canvas
S=[("Alex DEMO",[("525","Open/Male 200m Freestyle","2:40.10","02"),("631","Open/Male 100m Freestyle","1:11.50","03")]),
("Bella SAMPLE",[("104","Female 50m Backstroke","44.50","01"),("208","Female 200m Freestyle","2:59.00","02")]),
("Chris TESTA",[("208B","Open/Male 200m Freestyle","3:00.00","02"),("527","Open/Male 400m IM","6:35.00","03"),("101","Open/Male 100m Butterfly","1:20.00","01")]),
("Dana TWIN",[("314","Female 100m Backstroke","1:32.00","03")]),
("Eli MISMATCH",[("631","Open/Male 100m Freestyle","1:06.00","03")]),
("Jean-Luc VAN DER BERG-O'NEILL",[("105","Open/Male 200m Breaststroke","4:00.00","01")])]
n=sum(len(e) for _,e in S)
c=canvas.Canvas("demo/synthetic_entries_club_format.pdf"); y=800
def ln(t,size=9):
    global y; c.setFont("Helvetica",size); c.drawString(40,y,t); y-=14
ln("DEMO SPRING QUALIFIER 2027",16); ln("CLUB ACCEPTED ENTRIES",13)
ln("Swim England Level 3 Licensed Meet | Licence No. 0XX000000"); ln("Saturday 13th & Sunday and 14th March 2027 | Example Leisure Centre")
ln("Session 1 | Session 1 | Session 1 | Session 1 | Saturday 13 March | Warm-up 1.15 pm")
ln("Demo Club",13); ln(f"{len(S)} swimmers | {n} accepted entries"); ln("Times shown are those submitted."); y-=6
for name,ev in S:
    ln(name,11)
    for e,d,t,s in ev: ln(f"{e} | {d} | {t} | Session {s}")
c.save()
