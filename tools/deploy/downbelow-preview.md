# Down Below multiplayer preview

The `mine-look` Firebase channel uses the `downbelow-mine-look` Cloud Run service in `fps-csarko`, region `us-west1`. The live build still uses the shared signaling service. The browser sends only a room ID in the invite fragment. Both clients exchange WebRTC connection details through signaling.

The preview runs the signaling server image from the shared project with `ROLE=signaling`, `REGISTRY=memory` and `ALLOWED_ORIGINS=https://fps-csarko--mine-look-jdqhb7t8.web.app`. Its runtime account is `downbelow-mine-look@fps-csarko.iam.gserviceaccount.com` with no project roles. Public invocation lets browsers open the socket. Keep the service at zero to one instance so the host and guest share the same in-memory rooms. Open sockets can incur compute charges.

If Firebase recreates the channel at a different URL, update the preview service's allowed origin to that exact HTTPS origin. The deployment reads its endpoint from `mine_look_signaling_url` in `production.json`. To verify, open the preview, select Invite and open the copied link in a second browser. Both rosters should show 2 / 2 automatically. Repeat with the host already playing to check the late join.
