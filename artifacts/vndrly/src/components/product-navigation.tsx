import { Link, useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import { activeProduct, productNavigation } from "@/lib/product-navigation";
import SidebarButton from "./sidebar-button";

export function ProductNavigation({onNavigate}:{onNavigate?:()=>void}) {
  const {user}=useAuth(),brand=useBrand(),[location]=useLocation();
  return <div aria-label="Product navigation">{productNavigation(user).map(item=>{
    const Icon=item.icon;
    return <Link key={item.key} href={item.href} onClick={onNavigate} aria-current={activeProduct(location)===item.key?"page":undefined} data-testid={`product-${item.key}`}>
      <SidebarButton isActive={activeProduct(location)===item.key} testId={`nav-${item.key}`} branded={brand.isOrgBranded} brandPrimary={brand.primary} brandAccent={brand.accent}>
        <Icon className="w-4 h-4"/><span>{item.label}</span>
      </SidebarButton>
    </Link>;
  })}</div>;
}
