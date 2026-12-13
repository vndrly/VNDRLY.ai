# SiteCom recorded camera demo

Web browser only, mounted above the check-in / check-out card in its fullscreen
workspace. Map fullscreen, iOS and V/Win do not mount these players. Four unique
views play at a time; each selector offers six recordings. Hidden recordings
are not mounted. Leaving fullscreen destroys the players and mutes their audio.

John approved temporary official YouTube embeds on December 13, 2026 after the
search for clean reusable footage did not produce six convincing matching views.
No footage was downloaded or rehosted; YouTube branding and controls remain intact.
The chosen Security Standard recordings share a dry oilfield/industrial setting
and camera provider. They are **not verified to be one facility or simultaneous
recordings**, and are labeled recorded demos, never live site cameras.

| View | Original recording | Duration | Visual review |
| --- | --- | --- | --- |
| Gate traffic | https://www.youtube.com/watch?v=JxOcsddLx6o | 3:33 | Fixed elevated gravel entrance, fence, highway, daytime |
| Lease road | https://www.youtube.com/watch?v=ClIF6Lhfi0c | 1:31 | Scrub, lease road, speed and cattle-guard views, daytime |
| Water station wide | https://www.youtube.com/watch?v=8c2qakwpAyY | 1:05 | Semi/tanker, water-loading equipment, gravel yard, daytime |
| Water station detail | https://www.youtube.com/watch?v=Z1USjeULr0E | 2:46 | Tanker and loading pipes, same type of water station, daytime |
| Gate approach | https://www.youtube.com/watch?v=mhRwVjgvnwY | 1:46 | Entrance road, approaching vehicles, daylight |
| Gate detail | https://www.youtube.com/watch?v=iDAoBHIcYXM | 2:18 | Gate pavement, passing vehicles and plate detail, daylight |

Each short recording loops through YouTube's official playlist/loop parameters;
no repeated ten-minute file is stored on the server. Four players use bandwidth
on the viewer's connection. Provider ads, playback restrictions, availability and
autoplay policy remain under YouTube's control. Recorded surveillance software
chrome inside the original videos is part of the source footage.

Only the selected camera may supply audio. The other players are muted before
unmuting the selected one; player state is checked before V reports audio enabled.
A blocked attempt returns a failure and mutes every player. An API guard mutes
non-selected players if their embedded volume controls are used. Clicking the
selected audio button mutes all. The active button uses the company brand color.

V uses the existing permissioned screen-control registry, not new backend tools:
`demo-camera-view-1` through `demo-camera-view-4` expose the exact six choices,
and `demo-camera-audio` exposes Muted plus the four displayed camera names.
Explicit camera commands bypass check-in dictation only when these controls are
mounted. Business forms and save confirmations are unchanged.

The web CSP adds the official player API origins to script-src and the privacy
enhanced embed origin to frame-src. No wildcard, inline script or general
external media allowance is introduced. No API or database migration is needed.
