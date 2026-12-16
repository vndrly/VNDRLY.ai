import React from 'react';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {it,expect,vi,afterEach} from 'vitest';
const calls=vi.hoisted(()=>[] as string[]);
const extraPrograms=vi.hoisted(()=>[] as {id:string;title:string;equivalentCertification:null;courseIds:string[]}[]);
vi.mock('expo-router',()=>({router:{push:vi.fn()}}));
vi.mock('./CatalogAssign',()=>({default:()=> <button>Assign</button>}));
vi.mock('@/hooks/useColors',()=>({useColors:()=>({primary:'#00abcd',text:'#fff'})}));
vi.mock('@/lib/use-form-campaigns',()=>({useFormCampaigns:(path:string)=>{calls.push(path);return {loading:false,error:'',data:path.includes('/courses/')?{title:'Course',lessons:[{id:'L1',title:'Lesson',body:'Original instruction'}]}:{programs:[{id:'VUC003',title:'Hydrogen Sulfide Safety',equivalentCertification:'H2S qualification',courseIds:['VUC003-C01']},...extraPrograms],courses:[{id:'VUC003-C01',title:'Course'},{id:'VUC999-C01',title:'Unrelated course'}]}}}}));
import VndrlyUCatalog,{CatalogCourseRow,catalogCoursePercent} from './VndrlyUCatalog';
import {router} from 'expo-router';
afterEach(()=>{cleanup();extraPrograms.length=0;});
import courseDescriptions from '../../../../vndrly/src/lib/catalog-course-descriptions.json';
it('opens shared constituent course text without company copies',()=>{
 const view=render(<VndrlyUCatalog kind="programs"/>);
 expect(screen.getByText('Equivalent certification: H2S qualification')).toBeTruthy();
 view.rerender(<VndrlyUCatalog kind="courses"/>);
 fireEvent.click(screen.getByRole('button',{name:'All courses'}));
 expect(screen.getByText('Course')).toBeTruthy();
 expect(screen.getByText(courseDescriptions['VUC003-C01'])).toBeTruthy();
 expect(screen.queryByText('▸ Course')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Course'}));
 fireEvent.click(screen.getByRole('button',{name:'Lesson'}));expect(screen.getByText('Original instruction')).toBeTruthy();
 expect(calls.every(p=>p.startsWith('/api/work-hub/catalog'))).toBe(true);
});

it('opens only the selected certification courses in place without routing',()=>{
 function Workspace(){
  const [program,setProgram]=React.useState<string>();
  return <div data-testid="same-page"><VndrlyUCatalog kind={program?'courses':'programs'} courseProgramId={program} onOpenProgram={setProgram}/></div>;
 }
 const view=render(<Workspace/>),page=screen.getByTestId('same-page');
 vi.mocked(router.push).mockClear();
 fireEvent.click(screen.getByRole('link',{name:'Hydrogen Sulfide Safety'}));
 fireEvent.click(screen.getByRole('button',{name:'Hydrogen Sulfide Safety (1)'}));
 expect(screen.getByText('Course')).toBeTruthy();
 expect(screen.queryByText('Unrelated course')).toBeNull();
 expect(screen.getByTestId('same-page')).toBe(page);
 expect(router.push).not.toHaveBeenCalled();
});

it('shows 0, partial, and 100 on each course title row, and hides unknown progress',()=>{
 expect(catalogCoursePercent(undefined,'VUC003-C01')).toBeUndefined();
 expect(catalogCoursePercent([],'VUC003-C01')).toBe(0);
 expect(catalogCoursePercent([{id:'VUC003-C01',percent:38}],'VUC003-C01')).toBe(38);
 expect(catalogCoursePercent([{id:'VUC003-C01',percent:80,completedAt:'2026-12-11T15:00:00Z'}],'VUC003-C01')).toBe(100);
 const view=render(<CatalogCourseRow id="VUC003-C01" title="Progress course" completionPercent={0}/>);
 expect(screen.getByText('0%').parentElement?.contains(screen.getByText('Progress course'))).toBe(true);
 view.rerender(<CatalogCourseRow id="VUC003-C01" title="Progress course" completionPercent={38}/>);
 expect(screen.getByText('38%')).toBeTruthy();
 view.rerender(<CatalogCourseRow id="VUC003-C01" title="Progress course" completionPercent={100}/>);
 expect(screen.getByText('100%')).toBeTruthy();
 view.rerender(<CatalogCourseRow id="VUC003-C01" title="Progress course"/>);
 expect(screen.queryByText('0%')).toBeNull();expect(screen.queryByText('100%')).toBeNull();
});

it('keeps the state-dependent certification action beside its title in a bounded scroll list',()=>{
 render(<VndrlyUCatalog kind="programs"/>);
 const title=screen.getByRole('link',{name:'Hydrogen Sulfide Safety'});
 expect(screen.getByRole('button',{name:'Start'}).parentElement).toBe(title.parentElement);
 const list=screen.getByTestId('certification-master-list');
 expect(getComputedStyle(list).maxHeight).toBe('132px');
 expect(screen.getByText('Equivalent certification: H2S qualification')).toBeTruthy();
});

it('keeps records beyond the first fifteen available inside the bounded list',()=>{
 for(let i=0;i<17;i++)extraPrograms.push({id:'extra-'+i,title:'Certification '+i,equivalentCertification:null,courseIds:[]});
 render(<VndrlyUCatalog kind="programs"/>);
 expect(screen.getAllByRole('link')).toHaveLength(18);
 expect(screen.getByRole('link',{name:'Certification 16'})).toBeTruthy();
 expect(getComputedStyle(screen.getByTestId('certification-master-list')).maxHeight).toBe('1980px');
});

it('opens search matches and lets the user collapse and reopen a matching course group',()=>{
 render(<VndrlyUCatalog kind="courses" search="Hydrogen"/>);
 const group=screen.getByRole('button',{name:'Hydrogen Sulfide Safety (1)'});
 expect(group.getAttribute('aria-expanded')).toBe('true');
 expect(screen.getByRole('button',{name:'Course'})).toBeTruthy();
 fireEvent.click(group);
 expect(group.getAttribute('aria-expanded')).toBe('false');
 expect(screen.queryByRole('button',{name:'Course'})).toBeNull();
 fireEvent.click(group);
 expect(screen.getByRole('button',{name:'Course'})).toBeTruthy();
});
