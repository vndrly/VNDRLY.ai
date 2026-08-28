import VideoTemplate from "@/components/video/VideoTemplate";
import MidconFlywheelGateCommercial from "@/campaigns/midcon-flywheel-gate/MidconFlywheelGateCommercial";

export default function App() {
  const campaign = new URLSearchParams(window.location.search).get("campaign");
  return campaign === "midcon-flywheel-gate"
    ? <MidconFlywheelGateCommercial />
    : <VideoTemplate />;
}
