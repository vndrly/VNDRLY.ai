import React from 'react';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';

const {apiFetch,refetch}=vi.hoisted(()=>({apiFetch:vi.fn(),refetch:vi.fn()}));
vi.mock('@/lib/api',()=>({apiFetch}));
vi.mock('@/hooks/useColors',()=>({useColors:()=>({primary:'#00bdd5'})}));
vi.mock('@/hooks/use-gate-query',()=>({useGateQuery:()=>({data:[{id:71,type:'driver',issuer:'State',jurisdiction:'OK',number:'123',noExpiration:true}],isLoading:false,error:null,refetch})}));
vi.mock('../gate/GateChrome',()=>({useGateCopy:()=>(en:string)=>en,gateStyle:{text:{},muted:{}},GateRow:({label,onPress}:any)=><button onClick={onPress}>{label}</button>}));
vi.mock('../ProfileMiniCardButton',()=>({default:({children,onPress,accessibilityLabel,disabled}:any)=><button aria-label={accessibilityLabel} disabled={disabled} onClick={onPress}>{children}</button>}));
vi.mock('../DismissibleModal',()=>({default:({visible,children}:any)=>visible?<div role="dialog">{children}</div>:null}));
vi.mock('../OnboardingControls',()=>({BrandedOnboardingSelect:({label,value,onPress}:any)=><button aria-label={label} onClick={onPress}>{value}</button>,BrandedOnboardingField:({label,value,onChangeText}:any)=><label>{label}<input value={value} onChange={event=>onChangeText(event.target.value)}/></label>}));
vi.mock('../BrandedDateField',()=>({default:()=>null}));
vi.mock('../StatusShield',()=>({default:()=>null}));
vi.mock('./CredentialExpiryIndicator',()=>({default:()=>null}));
vi.mock('@/lib/credential-documents',()=>({uploadCredentialDocument:vi.fn(),openCredentialDocument:vi.fn()}));
import ProfileLicenses from './ProfileLicenses';

afterEach(()=>{cleanup();vi.restoreAllMocks();apiFetch.mockReset();refetch.mockReset();});

it('opens the web-equivalent add modal from the collapsed inline category without saving',()=>{
 render(<ProfileLicenses employeeId={7} inlineAdd/>);
 expect(screen.queryByRole('dialog')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Add license or regulatory credential'}));
 expect(screen.getByRole('dialog')).toBeTruthy();
 expect(screen.getByText('License or authorization record')).toBeTruthy();
 expect(screen.getByLabelText('License / credential number')).toBeTruthy();
 expect(apiFetch).not.toHaveBeenCalled();
});

it('requires confirmation and removes only the selected employee record',async()=>{
 const confirm=vi.spyOn(window,'confirm').mockReturnValue(false);
 render(<ProfileLicenses employeeId={7} inlineAdd/>);
 fireEvent.click(screen.getByRole('button',{name:'Licenses & regulatory credentials (1)'}));
 fireEvent.click(screen.getByRole('button',{name:'Remove'}));
 expect(apiFetch).not.toHaveBeenCalled();
 confirm.mockReturnValue(true);
 fireEvent.click(screen.getByRole('button',{name:'Remove'}));
 await waitFor(()=>expect(apiFetch).toHaveBeenCalledWith('/api/field-employees/7/licenses/71',{method:'DELETE'}));
 await waitFor(()=>expect(refetch).toHaveBeenCalledOnce());
});
