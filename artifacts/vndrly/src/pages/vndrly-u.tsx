import { Redirect, Route, Switch } from "wouter";
import LibraryPage from "./work-hub-library";

/** VNDRLY/U owns its product routes independently of Work Hub. */
export default function VndrlyUProduct() {
  return <Switch>
    <Route path="/vndrly-u/assignment/:instanceId">{params=><LibraryPage kind="assignment" id={params.instanceId}/>}</Route>
    <Route path="/vndrly-u/course/:courseId">{params=><LibraryPage kind="course" id={params.courseId}/>}</Route>
    <Route path="/vndrly-u/library/:itemId">{params=><LibraryPage id={params.itemId}/>}</Route>
    <Route path="/vndrly-u/bundle/:itemId">{params=><LibraryPage kind="bundle" id={params.itemId}/>}</Route>
    <Route path="/vndrly-u/training/:instanceId">{params=><LibraryPage kind="training" id={params.instanceId}/>}</Route>
    <Route path="/vndrly-u/checklist/:instanceId">{params=><LibraryPage kind="checklist" id={params.instanceId}/>}</Route>
    <Route path="/vndrly-u"><LibraryPage/></Route>
    <Route><Redirect to="/vndrly-u" replace /></Route>
  </Switch>;
}
