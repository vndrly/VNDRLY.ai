import { Children, isValidElement, useState, type ChangeEvent, type ReactElement, type SelectHTMLAttributes } from "react";
import { GateDropdown } from "../gate-dropdown";

/** The existing SiteCom picker, including its branded, trigger-width popup. */
export function EquipmentSelect({ children, value, defaultValue, onChange, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
 const [selected,setSelected]=useState(String(defaultValue??""));
 const options=Children.toArray(children).filter(isValidElement).map(child=>{
  const option=child as ReactElement<{value?:string|number;children?:React.ReactNode;disabled?:boolean}>;
  return {value:String(option.props.value??option.props.children??""),label:option.props.children,disabled:option.props.disabled};
 });
 return <GateDropdown exactWidth id={props.id} aria-label={props["aria-label"]} className="sitecom-camera-select equipment-select" disabled={props.disabled} value={String(value??selected)} options={options} onValueChange={next=>{setSelected(next);onChange?.({target:{value:next},currentTarget:{value:next}} as ChangeEvent<HTMLSelectElement>);}}/>;
}
