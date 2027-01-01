# Generates demo/synthetic_entries_multiclub.pdf - SYNTHETIC multi-club HY-TEK style list (fake swimmers/clubs).
from reportlab.pdfgen import canvas
CL=[("Alpha Aquatics",[("Able, Ann","Female",13,["#101 Girls 11&O 50 Free Prelims 33.02 #103 Girls 11&O 100 Back Prelims 1:10.55"],2,0),("Baker, Bo","Male",14,["#102 Boys 11&O 400 IM 5:14.22"],1,0)],
     ["11 Alpha Aquatics - 'A' #508 Girls 14-16 4x100 Medley Relay 4:34.00","Smith, Ann; Jones, Bo; Lee, Cat; Wu, Dee"],3,1),
 ("Demo SC",[("Demo, Alex","Male",12,["#525 Boys 11&O 200 Free Prelims 2:40.10 #408 Boys 14-16 4x100 Free Relay (4) 4:01.18","#631 Boys 11&O 100 Free Prelims 1:11.50"],2,1),
             ("Sample, Bella","Female",13,["#104 Girls 11&O 50 Back Prelims 44.50 #208 Girls 11&O 200 Free Prelims 2:59.00"],2,0),
             ("Testa, Chris A","Male",14,["#101 Boys 11&O 100 Fly Prelims 1:20.00 #527 Boys 11&O 400 IM 6:35.00"],2,0)],[],6,1),
 ("Zed ASC",[("Zee, Zed","Male",15,["#304 Boys 11&O 50 Back Prelims 32.17"],1,0)],[],1,0)]
c=canvas.Canvas("demo/synthetic_entries_multiclub.pdf")
for name,sw,relays,tot,rl in CL:
    y=800
    def ln(t,size=9):
        global y; c.setFont("Helvetica",size); c.drawString(30,y,t); y-=13
    ln("Demo Regional Authority HY-TEK's MEET MANAGER 8.0 - 01/03/2027 Page 1"); ln("Demo Long Course Championships 2027 - 20/03/2027",11); ln("Team Entries - All Events",11); ln(name,11)
    for i,(n,g,a,lines,ind,r) in enumerate(sw,1):
        ln(f" {i} {n} - {g} - Age: {a} - Ind/Rel: {ind} / {r}")
        for l in lines: ln(l)
    for l in relays: ln(l)
    ln(f"{name} Total Individual Entries: {tot} - Total Relays: {rl}"); c.showPage()
c.save()
