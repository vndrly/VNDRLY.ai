import React from 'react';
import {render,screen,fireEvent} from '@testing-library/react';
import {it,expect,vi} from 'vitest';
vi.mock('../repository-client',()=>({useRepository:()=>({data:{augmentations:[]}})}));
const calls=vi.hoisted(()=>[] as string[]);
const progressRecords=vi.hoisted(()=>({courses:undefined as {id:string;percent?:number;completedAt?:string|null}[]|undefined}));
vi.mock('./use-library',()=>({useLibrary:(path:string)=>{calls.push(path);return {loading:false,error:'',data:path.endsWith('/training/state')?{courses:progressRecords.courses,programs:[{id:'VUC003',complete:false},{id:'VUC004',complete:true,awardedAt:'2026-01-01',expiresAt:'2027-01-01',certNumber:'CERT-004'}]}:path.endsWith('/instruction')?{available:false,assigned:false}:path.includes('/to-complete')?{items:[]}:path.includes('/courses/')?{title:'Course',lessons:[{id:'L1',title:'Lesson',body:'Original lesson instruction'}]}:{programs:[{id:'VUC003',title:'Hydrogen Sulfide Safety',equivalentCertification:'H2S qualification',courseIds:['VUC003-C01']},{id:'VUC004',title:'Other certification',equivalentCertification:null,courseIds:['VUC003-C01']}],courses:[{id:'VUC003-C01',title:'Course'},{id:'VUC003-C01',title:'Course'}]}}}}));
import VndrlyUCatalog, {CatalogCoursePage, CatalogCourseRow, certificationValidity} from './vndrly-u-catalog';
it('reads the shared catalog and material without any company-library lookup',async()=>{
 const view=render(<VndrlyUCatalog kind="programs"/>);
 expect(screen.getByText('Equivalent certification: H2S qualification')).toBeTruthy();
 expect(screen.getByRole('link',{name:'Hydrogen Sulfide Safety'}).getAttribute('href')).toBe('/vndrly-u/bundle/VUC003');
 view.rerender(<VndrlyUCatalog kind="courses" search="Hydrogen Sulfide Safety"/>);fireEvent.click(screen.getByRole('button',{name:'Course'}));
 expect(await screen.findByText('Original lesson instruction')).toBeTruthy();
 expect(screen.getByRole('link',{name:'View Course'}).getAttribute('href')).toBe('/vndrly-u/course/VUC003-C01');
 expect(screen.getByText('Applies to certifications (2)')).toBeTruthy();
 expect(screen.getByRole('link',{name:/Other certification/,hidden:true}).getAttribute('href')).toBe('/vndrly-u/bundle/VUC004');
 expect(calls.every(p=>p.startsWith('/api/work-hub/catalog'))).toBe(true);
});
it('shows the course immediately with its training action on the same page',async()=>{
 render(<CatalogCoursePage id="VUC003-C01"/>);
 expect(await screen.findByText('Original lesson instruction')).toBeTruthy();
 fireEvent.click(await screen.findByRole('button',{name:'Start learning'}));
 expect((screen.getByRole('button',{name:'Start learning'}) as HTMLButtonElement).disabled).toBe(true);
 expect(screen.getByText('Online instruction is being prepared for this course.')).toBeTruthy();
 expect(await screen.findByText('Original lesson instruction')).toBeTruthy();
 expect(screen.queryByRole('link',{name:'View Course'})).toBeNull();
});

it('shows shared courses under each certification without view-mode buttons',()=>{
 const view=render(<VndrlyUCatalog kind="courses"/>);
 expect(screen.queryByText('Course')).toBeNull();
 for(const group of view.container.querySelectorAll('details')){group.open=true;fireEvent(group,new Event('toggle'));}
 expect(screen.getAllByText('Course')).toHaveLength(2);
 expect(screen.queryByRole('button',{name:'All courses'})).toBeNull();
 expect(screen.queryByRole('button',{name:'By certification'})).toBeNull();
});
it('filters certification groups by course and certification titles',()=>{
 const view=render(<VndrlyUCatalog kind="courses" search="Other certification"/>);
 expect(screen.getAllByText('Course')).toHaveLength(1);
 expect(screen.queryByText('Hydrogen Sulfide Safety')).toBeNull();
 view.rerender(<VndrlyUCatalog kind="courses" search="no-such-course"/>);
 expect(screen.getByText('No matches found.')).toBeTruthy();
});

it('keeps both assigned and completed certifications in Mine and applies search',()=>{
 const view=render(<VndrlyUCatalog kind="programs" mine/>);
 expect(screen.getByRole('link',{name:'Hydrogen Sulfide Safety'})).toBeTruthy();
 expect(screen.getByRole('link',{name:/Other certification/})).toBeTruthy();
 view.rerender(<VndrlyUCatalog kind="programs" mine search="Other"/>);
 expect(screen.queryByRole('link',{name:'Hydrogen Sulfide Safety'})).toBeNull();
 expect(screen.getByRole('link',{name:/Other certification/})).toBeTruthy();
});

it('marks completed certifications in both Mine and All',()=>{
 const view=render(<VndrlyUCatalog kind="programs" mine/>);
 const completed=screen.getByRole('link',{name:'Completed: Other certification'});
 expect(completed.closest('article')?.getAttribute('data-certification-complete')).toBe('true');
 expect(screen.getByRole('link',{name:'Hydrogen Sulfide Safety'}).closest('article')?.hasAttribute('data-certification-complete')).toBe(false);
 view.rerender(<VndrlyUCatalog kind="programs"/>);
 expect(screen.getByRole('link',{name:'Completed: Other certification'}).closest('article')?.getAttribute('data-certification-complete')).toBe('true');
});

it('colors expiration statuses using the 90-day warning window',()=>{
 const now=Date.parse('2026-11-20T12:00:00Z');
 expect(certificationValidity('2027-11-20',now).color).toBe('#22c55e');
 expect(certificationValidity('2027-01-01',now).label).toBe('Expiring soon');
 expect(certificationValidity('2027-01-01',now).color).toBe('#f59e0b');
 expect(certificationValidity('2026-11-19',now).color).toBe('#ef4444');
 expect(certificationValidity(null,now).label).toBe('No expiration recorded');
});
it('shows award date, expiration and certificate number on completed cards',()=>{
 render(<VndrlyUCatalog kind="programs" mine/>);
 expect(screen.getByText('Awarded: Jan 1, 2026')).toBeTruthy();
 expect(screen.getByText('Expires: Jan 1, 2027')).toBeTruthy();
 expect(screen.getByText('Certificate: CERT-004')).toBeTruthy();
});

it('offers Renew only for expiring or expired completed certifications',()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date('2026-11-20T12:00:00Z'));
 try {
  const view=render(<VndrlyUCatalog kind="programs" mine/>);
  expect(screen.getAllByRole('button',{name:'Renew'})).toHaveLength(1);
  vi.setSystemTime(new Date('2027-02-01T12:00:00Z'));
  view.rerender(<VndrlyUCatalog kind="programs" mine/>);
  expect(screen.getAllByRole('button',{name:'Renew'})).toHaveLength(1);
  vi.setSystemTime(new Date('2026-01-02T12:00:00Z'));
  view.rerender(<VndrlyUCatalog kind="programs" mine/>);
  expect(screen.queryByRole('button',{name:'Renew'})).toBeNull();
 } finally {vi.useRealTimers();}
});

it('renders accurate 0, partial and complete percentages beside course titles',()=>{
 progressRecords.courses=[{id:'VUC003-C01',percent:0}];
 const view=render(<CatalogCourseRow id="VUC003-C01" title="Percentage course"/>);
 expect(screen.getByText('0%').parentElement).toBe(screen.getByRole('heading',{name:'Percentage course'}).parentElement);
 progressRecords.courses=[{id:'VUC003-C01',percent:43}];
 view.rerender(<CatalogCourseRow id="VUC003-C01" title="Percentage course"/>);
 expect(screen.getByText('43%')).toBeTruthy();
 progressRecords.courses=[{id:'VUC003-C01',percent:100,completedAt:'2026-12-11T15:00:00Z'}];
 view.rerender(<CatalogCourseRow id="VUC003-C01" title="Percentage course"/>);
 expect(screen.getByText('100%')).toBeTruthy();
 progressRecords.courses=undefined;
 view.rerender(<CatalogCourseRow id="VUC003-C01" title="Percentage course"/>);
 expect(screen.queryByText('0%')).toBeNull();expect(screen.queryByText('100%')).toBeNull();
});

it('places the dynamic action in the certification heading and bounds the full list',()=>{
 const view=render(<VndrlyUCatalog kind="programs"/>);
 const link=screen.getByRole('link',{name:'Hydrogen Sulfide Safety'});
 const heading=link.closest('h3')!.parentElement!;
 expect(heading.querySelector('[data-certification-action] button')?.textContent).toBe('Start');
 const list=screen.getByRole('region',{name:'Certification list'});
 expect(list.style.maxHeight).toBe('calc(2148px)');
 expect(view.container.querySelectorAll('[data-certification-card]')).toHaveLength(2);
});

it('keeps company training inside the Course list and includes it in search results',()=>{
 render(<VndrlyUCatalog kind="courses" search="company-only" additionalCourses={<article>Company-only training</article>} additionalCourseCount={1}/>);
 expect(screen.getByText('Company-only training').closest('[aria-label="Course list"]')).toBeTruthy();
 expect(screen.queryByText('No matches found.')).toBeNull();
});
