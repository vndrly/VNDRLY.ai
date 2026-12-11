import {useState} from "react";
import {useLocation} from "wouter";
import {useTranslation} from "react-i18next";
import {Search} from "lucide-react";
import {WorkHubMiniCardButton} from "./chrome";
import "./home.css";
export default function CommunicationsHomeSearch() {
 const [value,setValue]=useState("");
 const [,navigate]=useLocation();
 const {i18n}=useTranslation();
 const es=i18n.language.startsWith("es");
 return <form className="hub-home-search" style={{width:"100%",marginLeft:0}} role="search" onSubmit={event=>{event.preventDefault();const query=value.trim();if(query.length>=2)navigate(`/work-hub/search?q=${encodeURIComponent(query)}`);}}>
  <input type="search" aria-label={es?"Buscar en Work Hub":"Search Work Hub"} placeholder={es?"Buscar en Work Hub":"Search Work Hub"} value={value} onChange={event=>setValue(event.target.value)} minLength={2} required/>
  <WorkHubMiniCardButton type="submit" aria-label={es?"Enviar búsqueda":"Submit search"}><Search aria-hidden="true"/></WorkHubMiniCardButton>
 </form>;
}
