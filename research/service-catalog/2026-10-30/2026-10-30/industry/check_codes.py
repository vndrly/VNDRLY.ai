import pdfplumber,re
from pathlib import Path
p=pdfplumber.open('research/service-catalog/2026-10-30/industry/originals/achilles-global-energy-2022.pdf')
for i in range(57,78):
 for w in p.pages[i].extract_words():
  if ((70<=w['x0']<120)or(300<=w['x0']<350)) and 173<=w['top']<780 and not re.fullmatch(r'3\.\d+\.\d+(?:\.\d+)?',w['text']):print(i+1,w['text'])
