import { Package } from "lucide-react";
import { EquipmentWorkspace } from "../equipment/equipment-workspace";
import PageBackButton from "../page-back-button";
import "../current-theme-page.css";

export function Assets() {
 return <section className="current-theme-page inventory-page equipment-map-page">
  <header className="equipment-map-page-heading"><PageBackButton size={33} fallbackHref="/"/><Package aria-hidden="true"/><h1>Equipment &amp; Tracking</h1></header>

  <div className="inventory-page-content"><EquipmentWorkspace withMap/></div>
 </section>;
}
