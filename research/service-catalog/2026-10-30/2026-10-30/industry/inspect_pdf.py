import pdfplumber
from pathlib import Path
B=Path('research/service-catalog/2026-10-30/industry')
with pdfplumber.open(B/'originals/achilles-global-energy-2022.pdf') as p:
 for i in [57,58,62,64,70,71,72,75]:
  (B/f'page-{i+1}.txt').write_text(p.pages[i].extract_text(),encoding='utf8')
 for i in [58,71]:p.pages[i].to_image(resolution=110).save(B/f'page-{i+1}.png')
