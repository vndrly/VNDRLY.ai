import { EquipmentWorkspace } from "../equipment/equipment-workspace";
import { ImplementationSurface } from "./surface";

export function Assets() {
  return (
    <ImplementationSurface
      module="assets"
      title="Inventory"
      description="Asset identity, custody, condition, and evidence history."
      currentTheme
    >
      <EquipmentWorkspace />
    </ImplementationSurface>
  );
}
