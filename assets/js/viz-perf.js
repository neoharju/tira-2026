/* Figures for chapter 33: the noise of a measurement, two load generators, the chains on the adders of a core, two branch
   predictors, the transpose in registers and in cache blocks, the slots of a core, and the roofline.
   Times are measurements of the chapter (GCC 16.2, 4 cores of an Intel Xeon of the Granite Rapids generation).
   The figures that run a small model say so. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, CodePanel, frame } = V;
  const { Board, Points, Lines, tools, range, plural, chart, curve, rng, comma } = V.kit;

  /* ---------------------------------------------- the noise of a measurement */
  register("bench-noise", (fig) => {
    // The time of one call in nanoseconds: 2000 samples on each of the two cores, in the order of the measurement. A sample has 3 digits in base 36.
    const RAW = [
      "38m3cf38j3cc3g73ce39u38j3f538m3cn39u3ct39w3fy3c538m3ch38j3by38l38l3c13gd3cm39v3d338j39u3f639w3ce3g93c238l39w3c338m3c438m3c138j3ed3ht39u3ff38j3ds38m39s3cr3i13fg38m3dn38m38m3c438m3d73nz3dc39u3cd39v38j3bv38m3c73g83c438m38m3cl38m3dk39x3c838m3eq3ca38m3c138j3c238j38j3c73fm3cm38m3e838k38j3c238m3bz3dg3c638m38m3cd38m3c538m3c738n3hx3dr38m3dt38m3cc38l38m3bt3d73c838m3cc38l38l3bv38m3c03fn3cj38m38m3bw39v3cb38m3bv38k3h63ew38m3c738m3d738m38m3c13fy3ca38m4er3aw3do38v38m3dk3dq3cb38j3px38k38j3dd38k3by3fy3c238m38m3c838m3by38m3c23e238n3c638m3c338m3c738j38j3cb3h53c938m3c838j38j3bw38m3ci3fo3c838m38m3ca38s3cf38l3c738m3ic3cg38j3d438m3c738j39w3de3g13dr38j3dj38j38j3lj38k3go3fk3cj39x3f339x39s3du38m3c73dw3bx38m38m3c538m3da39x3bz38m3fg3cg39w3ca39u3bu38k38j3c73d73c33au3bx38u38l3c438m3bx3f13f238k38j3c738m3ch38j3cf38m3eh3cb38m3cf38m3bw38m38m3c33da3c138m3c938k38j3c138m3d73gb3d73b738m3c839x3c138m3c238k3e03cb38m3yt39x3d338m39w3c73dr3c338m3by38m38m3ce38m3bt3e93bu38m38m3c838m3bt38m3c43dg38k3c938m3c738m3c038j38j3c63d93cb3aw3c038s38m3cn38m3ck3d53bu38m38m3cb38m3bu38m3cr38m3ls3cf39x3cb39w3d438m38m3c63ds3c638m3c038o3b63d139v3bv3fq3cl3eq38m3c238m3c438m3cd3du38m3c738m3c338m3c838m38m3c23dt3c838j3bt38m38m3c738m3qp3ew3ch38m38m3df38m3c738m3ck3dk38m3c338m3c638m3bz38m38m3du3hw3cb39w3c039x38m3d83a43c23ep3c838j3d438m39x3d638m3c13dd3bt38m38m3c638m3bu38m3ev38k3d03da38m46k38j3d938m38m3g73dg3dd38m3ok39v3c239x38m3c13df3c038m3by38m38m3bz38m3c13dm3ca38j38j3c538m3bz38m38m3bt3d03bv38m3bu38k38j3c038m3bt3db3ep3to3dt38m38m3de38m3bu3fi3eh38m38m3db38m3bx38m3bu38j3db3bx38m3cm38m3cm38k38j3c53d23cd3at3bz38j39u3bt38m3c03cx3c038j38j3c338m3bx38m3by38k3cv3c238m3bz38m3bz38m38m3bt3ct3c638m3bx3fc38k3du3b63db3fl3c839u38j3bs3bl3db39x3bv39u3de3by38m3c138m3l739w38m3f73f63cg39w3c738m3aq3dx39x3c43d83ca38m39x3bs3b53cb38m3da3gc38j3cb38m3c33c23e038m38m3db3d63c538m3by39s39i3do38m3da3dq3c439x3du38m39m3c139x3c93ei3bt38m38m3bu39h3c938m38m3bw3e53c038m3c338m38m3bz38m3by3dw3dn38k39u3by38m3d838m3c73ea3gj38m38m3da38k3d438t38m3de3gm3di38m3cm38o3c738k38j3c93ej3cg38m3cb38m38m3c638m3bz3h13c438k39u3ce38m3cw38m3ez38l3et3ce39x3c138m3c038m38m3bz3dk3bz38m3c038m38m3bt38m3c33ei3c138m38m3bx38m3c238j38j3bq3d83c638m3bv38m38m3bs38m3c93db3c03bg39a3dc38m3ee38m3bx3dt39q3de38m3c339x3bp38m38m3c93hh3cg39x3eq38m38m3c239w3cd3f43ca3a13c838m39x3bw38m3c93ee3bz38m38m3c038m3cc38m39x3by3dt3dh38m3c738m38m3c138m3bq3dl3c038l38m3c038m3bz38m3bz3d538m3c438m3c338m3bz38m38m3bt3df3c738m3c538m38m3bx38m3bw3d33c238m38m3c438m3c238m3ft3dg39v3dc39x3bu38m3c338m38m3c53fb3c338m3bw38m38m3d538m3da3e63ds38m38m3bu38m3c138m3bt38m3ex3cd38m3c438m3dw39x38m3d33dj3c238m3bs38m39q3bw39x3c73er3c238m38l3bw38m3c038j3bs38k3dt3cd38m3cp38m3c138j38j3qh3e93dc38m3d838k39n3dd38m3d53dp3cr38m4ez3a738u3d738m3bu3er3by39w3r439x38m3ch39u3da3hx3c439u38j3bw38m3br38j3ek38m3fd3bw3b33e438j3el38m39w3br3dv3by38m3c138m3hd3c538m3df3er3d938k38j3d738m3d838m3c53d638k3c138m3ca38m3bt38m38l3ca3dh3bx38m3bu38k38j3bu38m3bv3dk3c138j39i3bs38m3db38m3dw3dm38m3bp38m3cc38m3c538m38m3c43f63c239w3dd38m39w3c33cf3bw3fc3bw38m38m3br38m3bx38m3bt38j3d73fe3eo3c038m3ci38m38m3bu3dc3fp38m3c339x38m3c938m3bt3is3fy3an38m3fl38m3bv38l3ee3e13br38k38j3ea38m3cd38m38l3ci3ds3c638m3bt38m38m3bt38m3bw3df3bz38j38j3bu38m3bu38l3bs3d438m3cb38m3bz38m3dr38m38l3bq3d43c938m3bw38m38m3ce38m3bl3ga3by38k39o3dz38j3d139x3c33dg38m3bv38m3bt38m3ci38r39n3dd3f83bz39w3c838m38m3c438m3c73dg3bt38m38m3bw38m3c438m3ca38l3dp3bw38m3cj38j3ca38m38k3c03dk3bz38j3ca38m38m3bz38m3bw3fa3c239x38m3dc3a23by39u3c13b03d93bu38m3bv38m3c038k38j3em3ef3c039u3bu38m38l3c538m3bx3d73du38m39w3c139x3bs38m3cp38m3nt3c739w3bv38j3by38m38m3by3et3is38l3d438m38m3c638m3bq3d43d438k38j3c839y3d638m3by3eg38m3bs38m3c839r3c538m38m3c03de3ks39w3cn39x38l3c538m3bx3dr3c138m38m3c038m3bw39r3dh3eb39x3bv38m3by38m3cg38m38m3bx3h03c038m3c038m38m3br38m3bu3ed3bx38m38m3ca38m3bn38m3c13ds38o3cf38m3cd38m3bu38m38m3c03ec3c638m3bl39d38m3cb3as3dg3du3bw39u38j3by38m3df39x3c538m3fk3dk39x3c038m3db3lb39u3fp3dm3cb38m3da38m38m3cj38m3c43dy3bw38m38m3c138m3ek38m3d43df38m3bv38m3bm38m3cz38m38m3bt3gn3do3xh3bt39x3c439x38m3cg3de3c938m3o439w38m3cx39u3c83de3c838m38m3c138m3c538m3cd3fb39v3by38m3c138m3e038x39w3bx3ew3c838m3c438m38m3dl38m3d53dh3dl38k3a63f539b3dl38j3cn3fo3dx39u3z93ed3983cc39x3es3ta3ce3bv38m3bx38m3bx38m3co38m3im3d739x3bw38m3bv38m38m3by3gl3d838m3cy38k38j3c338m3bx3d93d138m38m3c438m3c638j3cf3a73hi3dc38j3e138l3c639m38m3dn3kh3f43993fq39x38m3dq38m3bx3eg3dl38m38m3c038m3e938m3ci3f038m38m39x3dk39x3c138m39x3bx3d93c138m3c238m38m3d138m3c03h33d838m3df38m38m3bx38m3by3fv3dh38m38m3d838j3c038k38j3c23dk3c138m3c338m38m3bz38m3bz3dq3cc38m38m3bz38m3c338m3c23db38k3bx38j3bv38m3by38k38j3bt3e33c538m3bq38m38o3c738m3bv3e53c838m38m3bw38m3dy38m3dk3e239x3eu38m3dg38m3cc39d38m3d23du3de38m3cw39x38m3c438m3c53gf3ca38m38m3c638m3bw38m3c23ew38m3cj38m3c738m3c338m38m3bu3dy3by38m3cc38k38j3cb38m3bw3db3cd38m38l3cd38m3c138j3c638m3dh3cm38m3c338m3c938k38j3bz3d83c838m3fy39x38l3ej3bs3hj3ib3f438j38j3eh38j3bx38m3eq3f438j3cd3ck3cg3kp43c3ck3dc3gy3ce38m39w3c238m3ds38m3c038k3ik3ce38m4db38o3f038o3eh38l3ea3dd38m3od38m3ed39e38m3dq3dj3df38m3c038m38l3c438m3bz3da3cd38m38m3by38m3cn38n3ca3e338m3c938m3bx38m3cn38m38m3c23ey3bz38m3d739639x3c638m3c73en3c738m39x3c038m3c038m3c838m3dw3c138m3bu38m3bw38m38o3by3l13dq38m3dk38n39x3dl38m3da3hh3c038m38p3k03do3c438m3bz3f6ess3be3dh38onva3e839w3cr3g73le38j3bt3cn38m3da38m3c63db38k3c038l3c63ls3d938l38j3dc3i83dh38m3dk38m38n3c038m3cg3dp3c638o38m3c838m3c838k3c43j63by39u38j3cl39w3c338m38l3by3dp3cb38o3c838n38o3by38m3c63it3c538n3dl38o38m3c338m3js3dw3dj38m38m3cw38n3c938j3c038j3dr3c138m3ci38o3c438m38l3c83dv3bx38l3bv38m38n3c138m3c03f43c338m38l3bo38m3cm38m38l3fi3f13cj39w3bz38n3cq3bf3b83cl3dk3ci38j3c038j38j3c638m3bx3ej3f039u3d43dx38m3eb38m3fo38m3lx3ch3b03d738j3c739w38m3c03gj3cl3ch3hh3ay3ok39x38m3cc3h23ch38j3dm38j3ge3c03nf3tc4a54jh4gl46v4a244q4e44dk4i349h4gs4jn3sp4fg4k64ev4484f04kq47j4ge4az4ho3vd44b48q4k94en4rc4944af47l3nc3fi39u3e33k63cp38j3be3d839x3c138j3dd38m3dk3dd39n3rx3i13ft38j39u3ck3go3e438m3g938m3hb39u38j3dm3dt3c238m3c138m38l3cc3aw3cb3cx3c339x38j3bu3l63bq39u3c338l3g53c638l3cf38m3c638j38j3c23d63by38m3bz38m38m3c738m3bx3dd3k838l38m3da38l",
      "3cv38j38j3ce39w3ca38j38j3c7y933c738n3da38j38j3ca38m3c2y9f3ce38k38k3db38n3bx38l3bty9r38k3c738l3c139w3c438m3a63c1yav3c738m3df38m38m3c138m3diyax3cp38m38l3dk38j3c238m3bzya038m3c639w3c738m3cm38m38l3c8yb63c838m3c338l39u3c138j3c6y9d3h739u3c139u38j3bt38m3bxy8t3cn38m39w3c738m3c738j38j3c2y8w3ci38m3dh38m38l3cb38l3bvya43cd39x38m3e938m3ci38j3cly8x3c938m39w3cj38j3c138m38l3c8y8r3g538m3da38m38m3dv38m3c7yan3cb39w3d139w38m3g138j3cjy993ch38m39w3c038m3cf38m3bz38my973d238m3eb38m3cj39x38m3c5y8p3cf39x3cj39w38l3bx38m3cmydc3c138l39x3c338m3c638l3cg38jy9r3ct38m3d338m3bv3fr38j3dfy933es3bw3ec3dg3a63ez3bh3d7yb33by38m39w3ct38m3bv38j3byyaz38m3c838m3dd38m3c838k38j3bxy953by39w3cp39w39y3c939u3ezy9b3de38l3dj3bc3b83e038m3cgy8q3c238l38m3da38m3c638m3cr38lya13c739x3c939w3cr38m38k3c7y9p3cd38m3d338m38m3c038m3c0y9q3c538m38m3e238m3bx38k3cb38my8z3ci39x3by38l3c438m38m3c5y9a3c438m3fz38m38l3dq38l3dpyax3ce39v38j3di38m3ca39w3e039xyah3cm39x3br38m3c838m38m3c2y993c838m3ib38m38m3ca38m3cbyb63c439x38m3c839x3fc38m3c3y9138l3c139w3cj38m3ca38m38l3cey8f3c638m3da38m39n3ce38j3c4y963c539x38m3df38m3c438m3cc38my9e3ck39w3cb38m3c538j38j3c2ya13c838m3dn38j38j3cg38m3cby9r3cv39x38l3dk38m3bw38j3ce38mycf3et39x3d038m3br38l38m3cay9d3c738m3d538m38m3bu38m3c0yau3c939x38m3d93n83wf3v03ypyjw3c138j3ce38j3cw3hh3dw3ruy7v3ff38m3dw38m38m3c438m3d5y8j3c639w38m3dx38m3c038m3bwy8738k3ce39x3bv38m3c138m38m3c1y983ch38m3d838k3bw3cm3e63feyb93d539u38j3e938m3c038m3bvy9p3c138m39w3bx38j3cf38m38m3bzy8x3dm38m3db38m38m3bw38m3buye23bn39w3ca39w38m3bv38m3c2y8738j3bz39x3c338m3c138k38j3c1y8e3cg38m3dd38j38j3c438m3bry8f3cb39x38l3gi38m3cj39x3bzy8a38j3c439x3bs38m3c538m38l3c0yd03ca38m3d938m38m3c438m3bwy963ca39x38m3cm3dq3c139w3c5y9a3dg38m39x3c638m3by38m38m3c3y9a3cn38m3dk38m38m3br38k3c0y8z3c339w38l3cc39x3bv38m3bxy9838m3cd39x3by38m3c438j38j3c7y9u3c438m3c539w3nl39u38j3cbyao3ci39u3bw38m38m3bx38m3bwy9e3c438m38m3d638m3c038m3bs38myc53df38m3c839w3ch38m38m3c6y8x3ci39w3c138m38l3cg38l3c0y913dn38m38m3do38m3ca38m3c738jy8f3du38m3cz39x3cb38m38l3c1y8g3c239u3bu38m38m3bt38m3bzy8h3cl38m38l3cb38m3dc38m38m3cby933dg38m3c639v38j3cb38m3bvy8h3bz38j39u3c738m3bz38m3c4y8f38m3c038m3dc38j3c038m38m3c6y8d3cm39u3ca39x38m3by38m3bty8l3c138m39x3bx38m3c738m3c0y8738m3fr38j3dc38j3by38j38j3c2y853cx39x3ce39v38j3bx38m3bwy843c938m39w3c238m3bu38m3buy8938k3dv38m3db38m3ea38k38j3c3y8k3ck39x3cd39v38j3c138m3c3y9x3d33en39u3bz38m3dd38m3c2y9r38k3cd38m3dd38m3c438k3cz3c5y883ci39y3c338m38m3ce38n3c0ya53c038m39w3c338m3c938m3e9y9z38k3c838m3eh38m3bw38m38m3c1y973bu38l3bv38m39x3c538m3bty963c538m39w3c138m3bt38m3juybt38m3do38l3dm38l3c538l38m3cny9x3c639w3c739w38m3c338m3bty9u3c238m39x3c638m3bs38m3byy9d38m3c238l3da38m3cb38m38l3bty963c539w3ca39x38m3bv38l3bzy923cv38m38m3c839x3d83f43edy9k3c938m38m3bw38m3d138m38l3d9yaf3c838m3cf38k3dc38m38m3c2y8t3c938k3dc38m38m3c638m3cbybh3cd39w38l3d738m3c738m38m3cry9b3cc39w3bx38m38m3c838m3c9yaf3cb38m3dl3d539u3cb38m3dsy8d3c338m38l3da38m3c438j3cc3dly9d3cj39w3cc39x3cf38m38m3cpy8l3c038m3dd38l38j3bw38m3cay8t3c838k38j3d938j3c138m3c438my8n3bw39x3c639x3ec38m38m3c3y8l3c538m3d438m38m3c838m3bvy843c038m38l3di3dd3dc38j3c039xy8c3c439w3bw38m3bu38k38j3bqy863c738m3dg38m38m3c538m3cey843ce38m38m3dv38m3br38l38m3c5y843c939w3by38l38m3c638m3c3y8m3cb38m39x3bz39e3da38j3dhy7y38j3c238m3di38m3c238k38j3bty9u3c739w3by39w38l3ch38m3c0y8h3cd38l39w3bs38j3by38m3c6y8938m3c538m3d838j3bs38k38j3cby8i3cb39w3c339v38j3c938m3bsy8g3cl38m39w3bw38m3bx38m3cby8338m3cq38j3db38j3c339n38l3bwy893c739w3d639x38m3c938m3c1y9k3fb38j39u3bt38m3bx38m3bzy9n38m3cf38m3d338m3bx38m38m3bxy9h3df38m3cg39x38m3c838m3cfy8p3ce38l39v3bt38m3cd38m3c138ky8z3cq38m3db38m3bx38m38l3c0yb63ho38j3c139w38l3c738m3c5y973c938k39u3cf38m3fx39x3c1yaq38k3bz38m3di38m3c238k38k3c3y973dd38m3cd39x38m3c738m3byy9m3cc39v38j3c139x3bs38m3bvy9i38m3cc38m3d738j3br38m38m3cfy963cc38m3ch39x38m3ix38j3bsya43bz39u38j3ce39x3c338m3ciy8j38m3c438m3dd38m3bz38k38j3c7yam3ca38m3c639x38m3c038m3c1y943c539x38m3ce39x3bz38m3bqy8j38m3ci39w3bs38m3bp38m38l3cay8d3ci38m3c039v38j3bw38l3c0y993cb39x38l3c539w3bw38j3bo38jy8o3ce38m3d338m3cp38m38m3c7yby3dj38j3c239w38j3bz38m3byy943cl39w38m3bw38m3ck38m3bw38kyas3c438m3eh38m3da38k38j3d6y8c3co39w3c139x38m3c738j3c4ya33c038m39x3cb38m3c638m3c038my873c338m3hr38m3c238m38m3bxy8e3c239x3bv39x38l3c538m3bzy983cf38m39w3bx38l3bx38m3c438kysn3tw3jx3to3kh3rl3q23j2y8d3c839u3co38j3aj3cj38j3e6y8r3c038m38o3ne39x3cc38j3ddya138m3cp38m3c338j3dg38k39g3i0ycr3c639w3bu39x38m3c238m3clycc3dx38m3dr3ac3ak3cb38m3cuydq3c038m38l3co38l3ei38x3d539wy8w3eq39w3cb39w3br38m39d3cly893cc38j3by38j39u3by38m3ldy9f3dt38m38m3dk38j3c438m3bzyab38l3c93b63c138m3br38m39z3c9y8l3cw38m3cb38m39w3c539o3egy8n3bz3cl38m3ds38r3dl38m3g3ydf3c238m39w3cl38m3bz38m38m3c9y9d3bz38m3d938m38m3bx38m3c3yan3c339x3ay3en38m3cc38m3dqy9k3c638l3gg3xz3kf3xn3ln3vez9x4le4kb3zy45q3re48dz093sq3uv3xm3t142f3y53w7z8d4dr4al4i14cj47w4ayzg34ed43v4923w743j43sz1k4gp3st42g46z4hk4bd42cz563z54094l845e3uu43pyww41e3ud48h3xp4ab48q4chz4x46w4ed3vp45e3yw485zbc46g3uk4523yw42i3u043bz8b41q3n74524br3vh3ymz8x45l3yd4cf3zi4ix3zn443z9j48r49x3px4ao3xq42yz1j44w46m3xf3vw40x3vf3vnzi140n4j13vy41q46y49izjr4li4fv4gf4eu4fg48wz7o46k3wx4hn4553xe3y23z6z893nf42k4164an4ab44izh14mk4mu4kg4l04gn4edz6f47b40b4be49e4dr43ezc54nd38z3fg38s3d33ad39h3duyc03dx3b13cz3af39o3cw3ap3d0ydi3c538o3de38p38r3bw38p3ceyaa3br38m38p3cz38n3bq38q38l3c0y8o3bs39x3c738m38m3c238m3bsy8v3c038j39u3bp38m3c338m3buy8g38m3dm38m3d038m3c638m38m3bry8d3i039x3c338k38j3bu38m3bsy9y3di38m38n3bx38j3gq38l3cwy9k3c639x38m3cv3a03ca38j38j3cvyc23bv39x3bu38l3bs38m38l3buyag3bs38m3bm39x38m3bs38j3bsy9p3cj39v38j3br39u3bp38m38l3bsy8l3bw38m3dh38m38m3cf39w3bxy893by38m38m3d638m3bx38m3bsy8038n3d738m3c239x3c938m38m3c1y9e3ca39w3bp38m38m3bu38m3cey7m3bv38m39w3bq38m3c138m3bxy8438m3by38m3d038m3c338m38l3bny7x3by39x3bw38j38j3bp38l3bpy7l3dt39a38m3bq38m3d338j3bo38my8v3c038m3cz38j3bu38m38m3bny913bx39x3by38m39w3bm38j3bny7q3bn38j39u3bv38m3bv38m3br38my7p3bu3f84im3qu3k538m3cuy9c38m3bw39x3c539x3bv38m38m3c0y813bw38m3cy38m38m3bp38o3bvy8i3cd38m38m3d338m3bu38m3bqyav38n3br39x3bv39x3bj38k38j3bpy9h3bz38l3cw38j38j3bw38m3btye73d838l38l3e839k3cu39h3cpycv38m3bx39w3bs39w3c738k38j3bny9z3c238m3ed38n38m3bw38m3c1y9d3c038m38l3de38m3gk38m",
    ];
    const N = 2000, FEW = 15, BINS = 148, T0 = 4, T1 = 50, W = 868, H = 384, X0 = 122, PW = 738, TALL = 134, TOP = [34, 206], NAME = ["a quiet core", "a busy neighbour on the core"];
    const u = (t) => Math.log(t / T0) / Math.log(T1 / T0), X = (t) => X0 + PW * u(t), us = (t) => (t < 10 ? t.toFixed(2) : t.toFixed(1));
    const stats = (v) => { const a = [...v].sort((p, q) => p - q), n = a.length; return { min: a[0], med: n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2, mean: v.reduce((p, q) => p + q, 0) / n }; };
    const sets = RAW.map((raw) => {
      const v = range(N, (i) => parseInt(raw.slice(3 * i, 3 * i + 3), 36) / 1000), bin = v.map((t) => Math.min(BINS - 1, Math.floor(BINS * u(t)))), high = new Array(BINS).fill(0);
      return { v, bin, rank: bin.map((b) => high[b]++), high, all: stats(v), slow: v.filter((t) => t > 20).length, x: Float32Array.from(v, u) };
    });
    // In the histogram, two points stand side by side in each row of a column.
    const step = (TALL - 6) / (Math.max(...sets.flatMap((q) => q.high)) / 2);
    for (const q of sets) { q.hx = Float32Array.from(q.bin, (b, i) => (b + (q.rank[i] % 2 ? 0.72 : 0.28)) / BINS); q.hy = Float32Array.from(q.rank, (r) => 1 - (1.4 + step * Math.floor(r / 2)) / TALL); }
    const ui = frame(fig, { title: "2000 samples on a quiet core and on a busy one" });
    const board = new Board(ui, W, H, { min: 680 });
    const clouds = sets.map((_, m) => new Points(board, [X0, TOP[m], PW, TALL], { palette: ["var(--vz-c5)", "var(--vz-bad)", "color-mix(in srgb, var(--vz-c7) 30%, transparent)"], size: 2.3, arc: 0.03, under: true }));
    let first = 40, shown = "";
    function points(at, instant) {
      const key = at === 0 ? "order" : at < 4 ? "columns" : "faint";
      if (key === shown) return;
      sets.forEach((q, m) => clouds[m].set({ x: at ? q.hx : q.x, y: at ? q.hy : Float32Array.from({ length: N }, (_, i) => (i + 0.5) / N), c: Uint8Array.from(q.v, (t) => (at > 3 ? 2 : t > 20 ? 1 : 0)), delay: at ? Float32Array.from({ length: N }, (_, i) => 1 - i / N) : undefined }, { time: shown && shown !== "faint" && key !== "faint" ? 1.5 : 0.5, instant }));
      shown = key;
    }
    function draw(at, instant) {
      const L = [];
      for (const t of [4, 5, 6, 8, 10, 15, 20, 30, 40, 50]) L.push({ k: `g${t}`, t: "line", x: X(t), y: TOP[0], x2: X(t), y2: TOP[1] + TALL, c: "is-hair is-grid" }, { k: `x${t}`, t: "text", x: X(t), y: TOP[1] + TALL + 13, s: String(t), c: "is-tick" });
      L.push({ k: "xn", t: "text", x: X0 + PW, y: TOP[1] + TALL + 32, a: "end", s: "time of one call (µs)", f: 12 });
      sets.forEach((q, m) => {
        const y = TOP[m], base = y + TALL, few = range(FEW, (i) => first + i), S = at > 3 ? stats(few.map((i) => q.v[i])) : q.all, on = at > 1, late = few.filter((i) => q.v[i] > 20).length;
        L.push({ k: `b${m}`, t: "line", x: X0, y: base, x2: X0 + PW, y2: base, c: "is-axis" });
        L.push({ k: `n${m}`, t: "text", x: X(17), y: y + 34, s: NAME[m], c: "is-strong is-over", f: 15 }, { k: `s${m}`, t: "text", x: X(17), y: y + 54, s: at > 3 ? `${late ? plural(late, "slow sample") : "no slow sample"} of ${FEW}` : `${plural(q.slow, "slow sample")} of ${comma(N)}`, c: "is-over", f: 12.5 });
        L.push({ k: `o${m}`, t: "text", x: X0 - 10, y: y + 6, a: "end", s: "first sample", f: 12, o: at ? 0 : 1 }, { k: `p${m}`, t: "text", x: X0 - 10, y: base - 6, a: "end", s: "last sample", f: 12, o: at ? 0 : 1 });
        // The three numbers of this core. In the last step they belong to 15 samples in a row.
        L.push({ k: `i${m}`, t: "line", x: X(S.min), y: y - 8, x2: X(S.min), y2: base, c: "is-ok", o: on ? 1 : 0 }, { k: `it${m}`, t: "text", x: X(S.min) - 6, y: y - 12, a: "end", s: `minimum ${us(S.min)}`, c: "is-ok is-strong is-over", f: 13, o: on ? 1 : 0 });
        L.push({ k: `d${m}`, t: "line", x: X(S.med), y: y - 8, x2: X(S.med), y2: base, c: "is-cur", o: on ? 1 : 0 }, { k: `dt${m}`, t: "text", x: X(S.med) + 6, y: y - 12, a: "start", s: `median ${us(S.med)}`, c: "is-cur is-strong is-over", f: 13, o: on ? 1 : 0 });
        const mx = X(S.mean), far = mx > X(5), tx = far ? mx : X(4.62);
        L.push({ k: `m${m}`, t: "line", x: mx, y: y + 16, x2: mx, y2: base, c: "is-c0 is-bold", o: at > 2 ? 1 : 0, g: at === 3 && far ? 0.3 : 0 }, { k: `ml${m}`, t: "line", x: mx, y: y + 16, x2: tx, y2: y + 16, c: "is-c0 is-bold", o: at > 2 && !far ? 1 : 0 }, { k: `mt${m}`, t: "text", x: tx + 7, y: y + 16, a: "start", s: `mean ${us(S.mean)}`, c: "is-c0 is-strong is-over", f: 14, o: at > 2 ? 1 : 0 });
        if (at > 3) {
          const pile = {};
          for (const i of few) { const b = q.v[i] > 20 ? "s" : "f", n = (pile[b] = (pile[b] || 0) + 1) - 1, cols = b === "f" ? 3 : 1; L.push({ k: `f${m}-${i}`, t: "dot", x: b === "f" ? X(4.32) + 9 * ((n % cols) - 1) : X(q.v[i]), y: base - 6 - 9 * Math.floor(n / cols), r: 4, c: `${b === "s" ? "is-bad" : "is-c5"} is-f`, start: [X0 + PW * q.hx[i], y + TALL * q.hy[i]], delay: 0.02 * n, g: b === "s" ? 0.3 : 0 }); }
        }
      });
      board.draw(L, instant);
      points(at, instant);
      ui.setCaption(say(null, at));
    }
    function say(f, at) {
      const some = sets[1].v.slice(first, first + FEW), slow = some.filter((t) => t > 20).length;
      return [
        "Every point is a sample: the time of 100 calls, divided by 100. The first samples are at the top. On the busy core, one sample in nine contains a time slice of a second program.",
        "The points fall down, and the height of a column shows how many samples took this long. Both cores have a sharp edge on the left. **Nothing is faster than 4.2 µs**, since no accident makes a program faster.",
        `The two cores have the same minimum and the same median, although ${sets[1].slow} samples of the busy one are ten times as slow.`,
        `The mean of the busy core is **${us(sets[1].all.mean)} µs**, twice as much as on the quiet one. Since no sample comes close to this value, it isn't the time of any call.`,
        `In practice, we take far fewer samples. Of these ${FEW}, ${slow ? (slow === 1 ? "one is slow" : `${slow} are slow`) : "none is slow"} on the busy core, which gives a mean of ${us(stats(some).mean)} µs. The mean changes all the time, while the median stays where it is.`,
      ][at];
    }
    const player = new Player(fig, { frames: [{ hold: 2.4 }, { hold: 2.4 }, { hold: 1.8 }, { hold: 2.2 }, { hold: 1 }], interval: 2400, say, apply: (f, i, instant) => draw(i, instant) });
    const rand = rng(8);
    tools(ui).button(`Take ${FEW} other samples`, () => { first = Math.floor(rand() * (N - FEW)); if (player.i === 4) draw(4); else player.go(4); });
    player.playWhenVisible();
  });

  /* ------------------------------------------ a load generator that waits, and one that doesn't */
  register("open-loop", (fig) => {
    // The experiment of the chapter: 10,000 requests, an answer after 0.1 ms, and five stops. The drawing shows the time around one stop.
    const S = 0.1, ALL = 10000, STOPS = 5, FROM = -20, SPAN = 180, W = 880, H = 372, X0 = 122, PW = 470, X = (t) => X0 + (PW * (t - FROM)) / SPAN, MS = 0.92;
    const BASE = [176, 318], NAME = ["closed loop", "open loop"], COL = ["is-c0", "is-c5"];
    let pause = 100, rate = 1000;
    // Percentiles as the histogram of task 2 gives them: 64 buckets in each power of two, and the largest value of the bucket.
    const bucket = (ms) => { const ns = Math.round(ms * 1e6), e = Math.floor(Math.log2(ns)) - 6; return e > 0 ? ((Math.floor(ns / 2 ** e) + 1) * 2 ** e - 1) / 1e6 : ms; };
    let sim = null;
    function run() {
      // The open loop: request i is planned for i * interval. The first request of a stop waits for the whole stop, and then the queue becomes shorter.
      const gap = 1000 / rate, late = [];
      for (let wait = pause; wait > S; wait += S - gap) late.push(wait);
      const slow = [Array(STOPS).fill(pause), late.flatMap((v) => Array(STOPS).fill(v))];
      const at = (k, p) => { const r = Math.ceil((p / 100) * ALL - 1e-9), i = ALL - r; return i < slow[k].length ? Math.min(pause, bucket(slow[k][i])) : S; };      // slow[k] goes from the slowest request down
      sim = { gap, late, at, slow };
    }
    const fmt = (v) => (v < 1 ? v.toFixed(1) : v < 10 ? v.toFixed(1) : String(Math.round(v)));
    const ui = frame(fig, { title: "One stop of a server, seen by two load generators" });
    const board = new Board(ui, W, H, { min: 700 });
    const lines = new Lines(board, [["var(--vz-c0)", 2.2], ["var(--vz-c5)", 2]], { fade: 0.01, light: 0.3 });
    const moment = (at) => (at === 0 ? 0.6 * -FROM : at === 1 ? 0.7 * pause - FROM : at === 2 ? pause - FROM : SPAN) / SPAN;
    function mesh() {
      run();
      const ends = [], kind = [], from = [], to = [], add = (k, t, wait, w) => { ends.push(X(t), BASE[k], X(t), BASE[k] - Math.max(1.6, MS * wait)); kind.push(k); from.push((t - FROM) / SPAN); to.push((t + wait - FROM) / SPAN); };
      for (let t = FROM; t < SPAN + FROM; t += 0.5) if (t < 0 || t >= pause) add(0, t, S);          // the closed loop sends a request every 0.1 ms, and the drawing has every fifth of them
      add(0, 0, pause);
      for (let i = Math.ceil(FROM / sim.gap); i * sim.gap < SPAN + FROM; i++) add(1, i * sim.gap, i >= 0 && i < sim.late.length ? sim.late[i] : S);
      lines.kinds = [["var(--vz-c0)", 2.4], ["var(--vz-c5)", Math.max(1.5, Math.min(4, 0.62 * sim.gap * PW / SPAN))]];
      lines.set({ ends, kind, from, to });
    }
    function draw(at, instant) {
      const L = [], now = moment(at) * SPAN + FROM, end = at > 3;
      // The server.
      L.push({ k: "sn", t: "text", x: X0 - 12, y: 27, a: "end", s: "the server", c: "is-strong", f: 13.5 }, { k: "s", t: "area", x: X(FROM), y: 16, w: PW, h: 22, r: 7, c: "is-ok", g: 0 });
      L.push({ k: "p", t: "area", x: X(0), y: 16, w: X(pause) - X(0), h: 22, r: 3, c: "is-bad bd-solid", g: at === 1 ? 0.3 : 0 }, { k: "pt", t: "text", x: (X(0) + X(pause)) / 2, y: 27, s: pause >= 40 ? `stopped, ${pause} ms` : "", c: "is-strong", f: 12.5 });
      BASE.forEach((y, k) => {
        L.push({ k: `h${k}`, t: "line", x: X0, y: y - MS * 100, x2: X0 + PW, y2: y - MS * 100, c: "is-hair is-grid" }, { k: `ht${k}`, t: "text", x: X0 + PW + 6, y: y - MS * 100, a: "start", s: "100 ms", c: "is-tick" });
        L.push({ k: `b${k}`, t: "line", x: X0, y: y + 2, x2: X0 + PW, y2: y + 2, c: "is-axis" });
        L.push({ k: `n${k}`, t: "text", x: X0 - 12, y: y - 38, a: "end", s: NAME[k], c: `is-strong ${COL[k]}`, f: 14 }, { k: `u${k}`, t: "text", x: X0 - 12, y: y - 20, a: "end", s: k ? "from the plan" : "from the send", f: 11.5 }, { k: `w${k}`, t: "text", x: X0 - 12, y: y - 5, a: "end", s: "to the answer", f: 11.5 });
      });
      L.push({ k: "gap", t: "text", x: X(0.36 * pause), y: BASE[0] - 14, s: pause >= 70 ? "sends nothing" : "", f: 12.5, o: at ? 1 : 0, delay: at === 1 ? 1.2 : 0 });
      for (const t of [0, 50, 100, 150]) L.push({ k: `x${t}`, t: "text", x: X(t), y: BASE[1] + 17, s: String(t), c: "is-tick" });
      L.push({ k: "xn", t: "text", x: X0 + PW, y: BASE[1] + 36, a: "end", s: "time in the run (ms)", f: 12 });
      L.push({ k: "now", t: "line", x: X(now), y: 44, x2: X(now), y2: BASE[1] + 6, c: "is-cur", o: end || now > SPAN + FROM - 1 ? 0 : 1, ease: "lin", time: TIME[at] });
      // The percentiles of the 10,000 requests.
      const px = 668, pw = 196, py = 104, ph = 214, P = (p) => px + (pw * -Math.log10(1 - p / 100)) / 4, Y = (v) => py + ph - (ph * v) / 125;
      for (const p of [0, 90, 99, 99.9, 99.99]) L.push({ k: `q${p}`, t: "line", x: P(p), y: py, x2: P(p), y2: py + ph, c: "is-hair is-grid" }, { k: `qt${p}`, t: "text", x: P(p), y: py + ph + 17, s: String(p), c: p === 99 ? "is-tick is-strong" : "is-tick" });
      for (const v of [0, 50, 100]) L.push({ k: `v${v}`, t: "line", x: px, y: Y(v), x2: px + pw, y2: Y(v), c: v ? "is-hair is-grid" : "is-axis" }, { k: `vt${v}`, t: "text", x: px - 7, y: Y(v), a: "end", s: v === 100 ? "100 ms" : String(v), c: "is-tick" });
      L.push({ k: "qn", t: "text", x: px + pw, y: py + ph + 36, a: "end", s: "percentile of 10,000 requests", f: 12 });
      if (end) {
        for (const k of [1, 0]) {
          const pts = [];
          for (let x = 0; x <= 4.0001; x += 0.05) pts.push([px + (pw * x) / 4, Y(sim.at(k, Math.min(99.99, 100 * (1 - 10 ** -x))))]);
          L.push(...curve(`c${k}`, pts, `${COL[k]} is-bold`));
          const v = sim.at(k, 99);
          if (k) L.push({ k: "p99", t: "text", x: P(99), y: py - 11, s: "p99", c: "is-strong", f: 13 }, { k: "p99l", t: "line", x: P(99), y: py, x2: P(99), y2: py + ph, c: "is-dash" });
          L.push({ k: `d${k}`, t: "dot", x: P(99), y: Y(v), r: 5, c: `${COL[k]} is-f`, g: 0.3 }, { k: `dt${k}`, t: "text", x: P(99) + (k ? -10 : 9), y: k ? Y(v) - 7 : Y(pause < 30 ? pause : v) - 13, a: k ? "end" : "start", s: `${fmt(v)} ms`, c: `is-strong is-over ${COL[k]}`, f: 14 });
        }
      }
      board.draw(L, instant);
      board.follow(at < 4 ? X(now) : W, instant);
      ui.setCaption(say(null, at));
    }
    function say(f, at) {
      const late = Math.floor(pause / sim.gap);
      return [
        `The server answers a request in 0.1 ms. The closed loop waits for this answer before it sends the next request, while the open loop follows a plan with ${comma(rate)} requests per second.`,
        "The server has stopped. The closed loop waits for a single answer and sends nothing in the meantime. In the open loop, the requests keep coming, and all of them must wait.",
        `The stop is over. The first request has waited ${pause} ms, and ${late === 1 ? "one more has" : `${late} more have`} arrived since then.`,
        `The server still needs some time to empty the queue. **${plural(sim.late.length, "request")} ${sim.late.length === 1 ? "was" : "were"} slow** in the open loop, whereas the closed loop has only seen a single one.`,
        `With ${comma(ALL)} requests and ${STOPS} such stops, the closed loop reports a p99 of **${fmt(sim.at(0, 99))} ms**. The true p99, as seen by the users, is **${fmt(sim.at(1, 99))} ms**.`,
      ][at];
    }
    const TIME = [1.2, 2.2, 1.8, 2.2, 0.6];
    mesh();
    let last = -1;
    const player = new Player(fig, { frames: TIME.map((t, i) => ({ hold: [1.6, 2.6, 2.4, 2.6, 1][i] })), interval: 1700, say, apply: (f, i, instant) => { draw(i, instant); board.clock(moment(i), instant || i < last ? 0 : TIME[i]); last = i; } });
    const again = () => { mesh(); if (player.i < 4) player.go(4, true); else { draw(4, true); board.clock(1, 0); } };
    const T = tools(ui);
    T.slider("Length of the stop", { min: 10, max: 120, step: 10, value: pause, format: (v) => `${v} ms` }, (v) => { pause = v; again(); });
    T.slider("Planned requests per second", { min: 200, max: 1500, step: 100, value: rate, format: comma }, (v) => { rate = v; again(); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------- the chains on the two adders of a core */
  register("chain-ports", (fig) => {
    const PORT = ["port 1", "port 5"], CYCLES = 24, ALL = 48, W = 868, X0 = 128, CW = 22, X = (c) => X0 + CW * c, KIND = [5, 0, 2, 1, 3, 6, 7, 4];
    // The table of the chapter for latency 2: GB/s of the sum with 1, 2, 4 and 8 accumulators. An addition has 32 bytes, and the core runs at 3.8 GHz.
    const MEASURED = [[1, 68], [2, 131], [4, 217], [8, 228]].map(([k, gb]) => [k, gb / 32 / 3.8]);
    let chains = 1, latency = 2, ops = [];
    // In each cycle, the accumulators whose last result is ready start an addition on a free adder. The one that has waited longest goes first.
    function run(k, l, cycles) {
      const ready = new Array(k).fill(0), out = [];
      for (let c = 0; c < cycles; c++) {
        const can = range(k).filter((i) => ready[i] <= c).sort((a, b) => ready[a] - ready[b] || a - b).slice(0, PORT.length);
        can.forEach((i, p) => { out.push({ i, c, p, n: out.length }); ready[i] = c + l; });
      }
      return out;
    }
    const rate = (k, l) => run(k, l, 240).filter((q) => q.c >= 120).length / 120;
    const ui = frame(fig, { title: "Dependency chains on two adders" });
    const H = 356, board = new Board(ui, W, H, { min: 700 });
    const text = (v) => v.toFixed(2).replace(/\.?0+$/, "");
    function draw(now, instant) {
      const L = [], need = latency * PORT.length, y1 = 74, yk = (i) => 146 + 24.5 * i, end = now === CYCLES, live = ops.filter((q) => q.c < now);
      // The array, and the additions that are finished.
      L.push({ k: "an", t: "text", x: X0 - 12, y: 20, a: "end", s: "vectors", c: "is-strong", f: 13 });
      for (let n = 0; n < ALL; n++) {
        const q = ops[n], taken = q && q.c < now, done = q && q.c + latency <= now;
        L.push({ k: `v${n}`, t: "cell", x: X0 + 11 * n + 5.5, y: 20, w: 9, h: 22, r: 3, c: `${taken ? `is-c${KIND[q.i]}` : ""} ${done ? "is-f" : ""} bd-flat`, o: taken ? 1 : 0.6 });
      }
      if (now && !end) L.push({ k: "now", t: "area", x: X(now - 1), y: 44, w: CW, h: yk(7) + 14 - 44, r: 5, c: "is-cur is-soft", g: 0 });
      for (let c = 0; c <= CYCLES; c += 4) L.push({ k: `x${c}`, t: "text", x: X(c), y: 48, s: String(c), c: "is-tick" });
      L.push({ k: "xn", t: "text", x: X0 - 12, y: 48, a: "end", s: "cycle", f: 12 });
      // The two adders: one place for each cycle.
      PORT.forEach((name, p) => {
        L.push({ k: `pn${p}`, t: "text", x: X0 - 12, y: y1 + 26 * p, a: "end", s: `adder, ${name}`, c: "is-strong", f: 13 });
        for (let c = 0; c < CYCLES; c++) L.push({ k: `s${p}-${c}`, t: "cell", x: X(c) + CW / 2, y: y1 + 26 * p, w: CW - 3, h: 21, r: 5, c: "is-slot" });
      });
      for (const q of live) L.push({ k: `a${q.n}`, t: "cell", x: X(q.c) + CW / 2, y: y1 + 26 * q.p, w: CW - 3, h: 21, r: 5, s: String(q.i + 1), f: 12, c: `is-c${KIND[q.i]} is-f`, g: q.c === now - 1 && !end ? 0.3 : 0, start: [X0 + 11 * q.n + 5.5, 20] });
      // The chain of each accumulator: an addition is as long as its latency, and the next one needs its result.
      for (let i = 0; i < 8; i++) {
        const used = i < chains;
        L.push({ k: `kn${i}`, t: "text", x: X0 - 12, y: yk(i), a: "end", s: `accumulator ${i + 1}`, f: 12.5, o: used ? 1 : 0.35 }, { k: `kl${i}`, t: "line", x: X0, y: yk(i), x2: X(CYCLES), y2: yk(i), c: "is-axis", o: used ? 1 : 0.35 });
      }
      for (const q of live) {
        const w = CW * Math.min(latency, now - q.c);
        L.push({ k: `k${q.n}`, t: "cell", x: X(q.c) + w / 2, y: yk(q.i), w: w - 2.5, h: 19, r: 5, s: String(q.n), f: 11, c: `is-c${KIND[q.i]}`, start: [X(q.c) + 2, yk(q.i), 2, 19], g: 0 });
      }
      // The speed for each number of accumulators.
      const px = 716, bw = 18, py = 74, base = 296, Y = (v) => base - ((base - py) * v) / 2;
      L.push({ k: "bn", t: "text", x: px - 26, y: 24, a: "start", s: "additions in a cycle", c: "is-strong", f: 13 });
      for (const v of [0, 1, 2]) L.push({ k: `by${v}`, t: "line", x: px - 6, y: Y(v), x2: px + 8 * bw, y2: Y(v), c: v ? "is-hair is-grid" : "is-axis" }, { k: `bt${v}`, t: "text", x: px - 13, y: Y(v), a: "end", s: String(v), c: "is-tick" });
      for (let k = 1; k <= 8; k++) {
        const v = rate(k, latency), x = px + bw * (k - 0.5), on = k === chains;
        L.push({ k: `h${k}`, t: "area", x: x - bw / 2 + 1.5, y: Y(v), w: bw - 3, h: base - Y(v), r: 3, c: on ? "is-cur bd-solid" : "is-c7", g: 0, start: [x - bw / 2 + 1.5, base, bw - 3, 0] }, { k: `ht${k}`, t: "text", x, y: base + 13, s: String(k), c: `is-tick ${on ? "is-strong is-cur" : ""}` });
      }
      L.push({ k: "bx", t: "text", x: px + 4 * bw, y: base + 32, s: "accumulators", f: 12 });
      if (latency === 2) for (const [k, v] of MEASURED) L.push({ k: `m${k}`, t: "dot", x: px + bw * (k - 0.5), y: Y(v), r: 4.5, c: "is-c0 is-f", g: 0 });
      L.push({ k: "md", t: "dot", x: px - 20, y: 45, r: 4.5, c: "is-c0 is-f", g: 0, o: latency === 2 ? 1 : 0 }, { k: "mt", t: "text", x: px - 10, y: 45, a: "start", s: "measured", f: 12, o: latency === 2 ? 1 : 0 });
      for (let k = 1; k <= 8; k++) L.push({ k: `pick${k}`, t: "area", x: px + bw * (k - 1), y: py - 8, w: bw, h: base - py + 26, r: 3, c: "is-soft is-pick", o: 0.01, say: plural(k, "accumulator") });
      board.draw(L, instant);
      board.follow(now ? X(Math.min(now, CYCLES - 4)) : X0 + 160, instant);
      ui.setCaption(say(null, now));
    }
    function say(f, now) {
      const need = latency * PORT.length;
      if (!now) return `An addition takes ${plural(latency, "cycle")} and requires the previous result of its accumulator. The core has two adders, and both of them can start an addition in every cycle.`;
      if (now < CYCLES) return chains === 1 ? "Every addition must wait for the one before it. This is a **dependency chain**, and most of the places in the adders remain empty."
        : chains < need ? "Every accumulator is a chain of its own, and the chains don't wait for each other. However, there are too few of them to fill both adders."
        : chains === need ? "While one of the accumulators waits for its last result, the others are ready. Both adders therefore start an addition in every cycle."
        : "There are more chains than the adders can serve. An accumulator whose last result is ready must now also wait for a free adder.";
      return chains < need ? `After ${CYCLES} cycles, ${ops.filter((q) => q.c + latency <= CYCLES).length} vectors are added, and the adders were idle for **${Math.round(100 * (1 - rate(chains, latency) / 2))} %** of the time. To fill them, we need latency × adders = ${latency} × 2 = **${need}** accumulators.`
        : chains === need ? `With **${plural(need, "accumulator")}**, both adders are always busy. This is exactly the number from the formula: ${latency} × 2 = ${need}.`
        : `${chains} accumulators aren't faster than ${need}. The adders are already full, and the gaps in the chains show that every accumulator must wait for a free one.`;
    }
    ops = run(chains, latency, CYCLES);
    const player = new Player(fig, { frames: range(CYCLES + 1, (c) => ({ hold: c === 0 ? 5 : c < 5 ? 2 : 1 })), interval: 420, say, apply: (f, i, instant) => draw(i, instant) });
    const again = () => { ops = run(chains, latency, CYCLES); if (player.i < CYCLES) player.go(CYCLES); else draw(CYCLES); };
    const T = tools(ui);
    const S = T.slider("Accumulators", { min: 1, max: 8, value: chains }, (v) => { chains = v; again(); });
    T.slider("Latency of an addition", { min: 1, max: 4, value: latency, format: (v) => plural(v, "cycle") }, (v) => { latency = v; again(); });
    board.pick((key) => { const k = /^pick(\d)$/.exec(key); if (k) { chains = +k[1]; S.set(chains); again(); } });
    player.playWhenVisible();
  });

  /* -------------------------------------------------------- two branch predictors */
  register("branch-predictor", (fig) => {
    const N = 36, PAST = 4, W = 868, H = 352, X = (i) => 129 + 20.6 * i, ROW = [30, 66, 100], TN = (t) => (t ? "T" : "N"), clamp = (v) => Math.max(0, Math.min(3, v));
    const DATA = { random: () => { const r = rng(63); return range(N, () => r() < 0.5); }, sorted: () => range(N, (i) => i < N / 2), third: () => range(N, (i) => i % 3 !== 2) };
    let kind = "random", taken = DATA.random(), log = [];
    // Both predictors see the same branches. The first has one counter, and the second has a counter for each history of 4 results.
    function run() {
      const table = new Array(2 ** PAST).fill(1), w = [0, 0];
      let one = 1, past = 0;
      log = [{ one, table: [...table], past, w: [0, 0] }];
      taken.forEach((t, i) => {
        const was = [one, table[past]], g = was.map((v) => v >= 2), used = past;
        one = clamp(one + (t ? 1 : -1)); table[used] = clamp(table[used] + (t ? 1 : -1));
        past = ((past << 1) | (t ? 1 : 0)) & (2 ** PAST - 1);
        g.forEach((v, k) => { if (v !== t) w[k]++; });
        log.push({ i, t, g, was, used, one, table: [...table], past, w: [...w] });
      });
    }
    const ui = frame(fig, { title: "Two predictors and the same 36 branches" });
    const board = new Board(ui, W, H, { min: 700 });
    const AX = (v) => 46 + 52 * v, AY = 262, BX = (e) => 326 + 34.4 * e, BY = (v) => 304 - 19 * v, HX = (j) => 524 + 26 * j, HY = 160;
    const word = (e) => range(PAST, (b) => TN((e >> (PAST - 1 - b)) & 1)).join("");
    function draw(at, instant) {
      const L = [], now = log[at], end = at === N, cur = at - 1;
      ["branch", "one counter", "with history"].forEach((s, r) => L.push({ k: `n${r}`, t: "text", x: 108, y: ROW[r], a: "end", s, c: "is-strong", f: 13 }));
      // The results, and the guesses of both predictors.
      for (let i = 0; i < N; i++) {
        const q = log[i + 1], seen = i < at;
        L.push({ k: `r${i}`, t: "cell", x: X(i), y: ROW[0], w: 18, h: 26, r: 5, s: TN(taken[i]), f: 12.5, c: `is-mono is-pick ${taken[i] ? "is-c3" : "is-c7"} ${i === cur && !end ? "is-f" : ""}`, o: seen ? 1 : 0.5, g: i === cur && !end ? 0.3 : 0, say: `branch ${i + 1}, ${taken[i] ? "taken" : "not taken"}` });
        [0, 1].forEach((k) => {
          if (!seen) { L.push({ k: `s${k}-${i}`, t: "cell", x: X(i), y: ROW[k + 1], w: 18, h: 24, r: 5, c: "is-slot" }); return; }
          const ok = q.g[k] === q.t;
          L.push({ k: `g${k}-${i}`, t: "cell", x: X(i), y: ROW[k + 1], w: 18, h: 24, r: 5, s: TN(q.g[k]), f: 12, c: `is-mono ${ok ? "is-ok" : "is-bad is-f"}`, g: i === cur && !end && !ok ? 0.3 : 0, start: [k ? BX(q.used) : AX(q.was[0]), k ? BY(q.was[1]) : AY] });
        });
      }
      // The predictor with one counter: four states.
      L.push({ k: "an", t: "text", x: AX(1.5), y: 160, s: "one counter for the branch", c: "is-strong", f: 13 });
      L.push({ k: "a0", t: "text", x: AX(0.5), y: 216, s: "guess N", f: 12.5 }, { k: "a1", t: "text", x: AX(2.5), y: 216, s: "guess T", f: 12.5 }, { k: "am", t: "line", x: AX(1.5), y: 208, x2: AX(1.5), y2: 296, c: "is-dash" });
      for (let v = 0; v < 4; v++) L.push({ k: `c${v}`, t: "dot", x: AX(v), y: AY, r: 18, s: String(v), f: 14, c: v === now.one ? "is-cur" : "", g: 0 });
      L.push({ k: "tok", t: "dot", x: AX(now.one), y: AY, r: 23, c: "is-ring is-cur", g: at && !end ? 0.3 : 0 });
      L.push({ k: "aw", t: "text", x: AX(1.5), y: 330, s: `${now.w[0]} wrong`, c: `is-num ${now.w[0] ? "is-bad" : ""}`, f: 17 });
      // The predictor with history: the last four results choose one of 16 counters.
      L.push({ k: "bn", t: "text", x: HX(0) - 24, y: HY, a: "end", s: "the last 4 results", c: "is-strong", f: 13 });
      const first = Math.max(0, at - 1) - PAST, used = at ? now.used : now.past;
      for (let j = 0; j < PAST; j++) L.push({ k: `hs${j}`, t: "cell", x: HX(j), y: HY, w: 22, h: 26, r: 5, c: "is-slot" });
      for (let j = 0; j < PAST; j++) { const b = first + j, t = b >= 0 && taken[b]; L.push({ k: `h${b}`, t: "cell", x: HX(j), y: HY, w: 22, h: 26, r: 5, s: TN(t), f: 13, c: `is-mono ${t ? "is-c3" : "is-c7"}`, o: b < 0 ? 0.6 : 1, start: b >= 0 ? [X(b), ROW[0]] : undefined, hop: 14, g: 0 }); }
      L.push({ k: "way", t: "line", x: HX(1.5), y: HY + 16, x2: BX(used), y2: BY(3) - 16, c: "is-cur", head: 9 });
      L.push({ k: "b0", t: "text", x: 298, y: BY(0.5), a: "end", s: "N", f: 12.5 }, { k: "b1", t: "text", x: 298, y: BY(2.5), a: "end", s: "T", f: 12.5 }, { k: "bm", t: "line", x: BX(0) - 18, y: BY(1.5), x2: BX(15) + 18, y2: BY(1.5), c: "is-dash" });
      for (let e = 0; e < 16; e++) {
        const on = e === used && !end, seen = now.table[e] !== 1 || log.slice(1, at + 1).some((q) => q.used === e);
        if (on) L.push({ k: "col", t: "area", x: BX(e) - 16, y: BY(3) - 13, w: 32, h: 100, r: 7, c: "is-cur is-soft", g: 0 });
        for (let v = 0; v < 4; v++) L.push({ k: `t${e}-${v}`, t: "cell", x: BX(e), y: BY(v), w: 25, h: 15, r: 4, c: "is-slot" });
        L.push({ k: `v${e}`, t: "cell", x: BX(e), y: BY(now.table[e]), w: 25, h: 15, r: 4, s: String(now.table[e]), f: 11, c: `${on ? "is-cur is-f" : now.table[e] > 1 ? "is-c3" : "is-c7"}`, o: seen ? 1 : 0.45, g: on ? 0.3 : 0 });
        L.push({ k: `w${e}`, t: "text", x: BX(e), y: BY(0) + 20, s: word(e), c: `is-tick ${on ? "is-strong is-cur" : ""}`, f: 10.5 });
      }
      L.push({ k: "bw", t: "text", x: 858, y: HY, a: "end", s: `${now.w[1]} wrong`, c: `is-num ${now.w[1] ? "is-bad" : ""}`, f: 17 });
      board.draw(L, instant);
      board.follow(end ? W / 2 : at ? X(cur) : 0, instant);
      ui.setCaption(say(null, at));
    }
    const DURING = {
      random: "The results are random, and neither of the predictors can find a pattern in them. Both are wrong about every second time.",
      sorted: "As long as the result stays the same, all of the guesses are right. When it changes from T to N, both predictors must first learn the new direction.",
      third: "Every third branch isn't taken. The single counter never learns this, whereas the other predictor has a separate counter for every situation.",
      own: "These are your own results. The right guesses are green, and the wrong ones are red.",
    };
    function say(f, at) {
      const { w } = log[at];
      if (!at) return "A branch is either taken (T) or not (N). A counter goes up by one for a T and down by one for an N. At 2 or 3, its guess is T. You can click on a branch to change it.";
      if (at < 7) return "The first predictor only has a single counter. The second one remembers the last 4 results, and they select one of its 16 counters.";
      if (at < N) return DURING[kind];
      return { random: `The single counter was wrong ${w[0]} times, and the predictor with history ${w[1]} times. Since the results are random, there's nothing to learn. The \`if\` in a partition of random data is such a branch.`,
        sorted: `The single counter was only wrong once at the start, and twice when the direction changed. The other predictor made ${w[1] - w[0]} more mistakes, since a new history starts with a new counter.`,
        third: "The single counter always guesses T and is wrong every third time. The other predictor was only wrong at the start, since a given history is always followed by the same result.",
        own: `The single counter was wrong ${plural(w[0], "time")}, and the predictor with history ${plural(w[1], "time")}. On our core, every wrong guess costs about 25 cycles.` }[kind];
    }
    run();
    const player = new Player(fig, { frames: range(N + 1, (i) => ({ hold: i === 0 ? 4 : i < 6 ? 2.4 : 1 })), interval: 620, say, apply: (f, i, instant) => draw(i, instant) });
    const T = tools(ui).toggle("Branches", [["random", "Random"], ["sorted", "Sorted data"], ["third", "Every third isn't taken"]], kind, (k) => { kind = k; taken = DATA[k](); run(); player.go(0, true); player.play(); });
    board.pick((key) => { const m = /^r(\d+)$/.exec(key); if (!m) return; player.pause(); taken[+m[1]] = !taken[+m[1]]; kind = "own"; T.set(null); run(); if (player.i < N) player.go(N); else draw(N); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------- the transpose of 8 × 8 floats */
  register("transpose8", (fig) => {
    // The shuffles on arrays of 8 values, as the instructions do them. A value is its row and its column.
    const lo = (a, b) => [a[0], b[0], a[1], b[1], a[4], b[4], a[5], b[5]], hi = (a, b) => [a[2], b[2], a[3], b[3], a[6], b[6], a[7], b[7]];
    const shuffle = (imm) => (a, b) => range(8, (l) => (l % 4 < 2 ? a : b)[(l & 4) + ((imm >> (2 * (l & 3))) & 3)]);
    const permute = (imm) => (a, b) => [imm & 3, (imm >> 4) & 3].flatMap((q) => (q & 2 ? b : a).slice(4 * (q & 1), 4 * (q & 1) + 4));
    const halves = (from) => (a, b) => [...a.slice(from, from + 4), ...b.slice(from, from + 4)];
    // A step: its name, and for each new register the function, the two registers that it reads, and the port that is busy with it.
    const UNPACK = [0, 2, 4, 6].flatMap((k) => [[lo, k, k + 1, 0], [hi, k, k + 1, 0]]), SHUFFLE = [[0, 2], [1, 3], [4, 6], [5, 7]].flatMap(([a, b]) => [[shuffle(0x44), a, b, 1], [shuffle(0xee), a, b, 1]]);
    const both = (s) => [s, s];      // one caption for the first two registers of a step and for the others
    const WAYS = {
      rows: { names: ["r", "t", "u", "out"], heads: ["8 loads", "unpack", "shuffle", "permute"], cycles: 16, first: [[0, 1], [0, 1], [0, 4]],
        steps: [UNPACK, SHUFFLE, [0x20, 0x31].flatMap((imm) => range(4, (k) => [permute(imm), k, k + 4, 0]))], lines: [[1, 2], [3, 4], [5, 6]],
        code: "t0 = _mm256_unpacklo_ps(r0, r1);              // and (r2, r3), (r4, r5), (r6, r7)\nt1 = _mm256_unpackhi_ps(r0, r1);\nu0 = _mm256_shuffle_ps(t0, t2, 0x44);         // and (t1, t3), (t4, t6), (t5, t7)\nu1 = _mm256_shuffle_ps(t0, t2, 0xEE);\nout0 = _mm256_permute2f128_ps(u0, u4, 0x20);  // and (u1, u5), (u2, u6), (u3, u7)\nout4 = _mm256_permute2f128_ps(u0, u4, 0x31);",
        say: ["Eight registers contain the 8 rows, and every row has a colour of its own. The value `25`, for example, is in row 2 and column 5. In the end, every register should contain a column.",
          ...both("`unpacklo` and `unpackhi` take the values of two rows in turns. After this step, two neighbours in a column are also neighbours in a register."),
          ...both("`shuffle_ps` takes two values from one register and two from another, which gives us four neighbours of a column. So far, no value has left its half of the register."),
          "`permute2f128` joins the halves of two registers. This is the only step in which a value can cross the middle.", "Every register now contains a column. Of the 24 shuffles, 16 can only run on port 5, which explains why the function takes 16 cycles."] },
      halves: { names: ["in", "r", "t", "out"], heads: ["the memory", "16 loads", "unpack", "shuffle"], cycles: 11, first: [[0, 4], [0, 1], [0, 1]],
        steps: [[0, 4].flatMap((from) => range(4, (k) => [halves(from), k, k + 4, -1])), UNPACK, SHUFFLE], lines: [[1], [2, 3], [4, 5]],
        code: "r0 = halves(in, in + 4 * in_stride);         // two loads of 128 bits, joined by _mm256_insertf128_ps\nt0 = _mm256_unpacklo_ps(r0, r1);              // and (r2, r3), (r4, r5), (r6, r7)\nt1 = _mm256_unpackhi_ps(r0, r1);\nout0 = _mm256_shuffle_ps(t0, t2, 0x44);       // and (t1, t3), (t4, t6), (t5, t7)\nout1 = _mm256_shuffle_ps(t0, t2, 0xEE);",
        say: ["This time, the 8 rows are still in memory. Since a load can also fill half of a register, we can do the last step first.",
          ...both("One half of `r0` comes from row 0, and the other one from row 4. `insertf128` reads its half directly from memory and doesn't need port 5 for this."),
          ...both("The unpacks are the same as before: two neighbours in a column become neighbours in a register."),
          "The shuffles are also the same, but they are now the last step.", "The two halves of a column are already in the same register, and we don't need the permutes any more. With only 8 shuffles left on port 5, the function takes 11 cycles."] },
    };
    const W = 900, H = 356, TW = 19, X = (g, l) => 46 + 232 * g + TW * l + (l > 3 ? 7 : 0), Y = (k) => 56 + 28 * k;
    let way = "rows", follow = [2, 5], grids = [], code = null;
    const ui = frame(fig, { title: "From 8 rows to 8 columns" });
    const board = new Board(ui, W, H, { min: 720 });
    const start = range(8, (r) => range(8, (c) => [r, c]));
    const same = (a, b) => a[0] === b[0] && a[1] === b[1], place = (g, v) => { for (let k = 0; k < 8; k++) for (let l = 0; l < 8; l++) if (same(grids[g][k][l], v)) return [k, l]; return null; };
    function build() {
      const q = WAYS[way];
      grids = [start];
      for (const step of q.steps) { const from = grids[grids.length - 1]; grids.push(step.map(([fn, a, b]) => fn(from[a], from[b]))); }
      ui.side.textContent = "";
      code = new CodePanel(ui.side, q.code, "c++");
    }
    function draw(at, instant) {
      const q = WAYS[way], L = [], g = Math.ceil(at / 2), half = at % 2 === 1;      // the grid that is filled now, and if only its first two registers are there
      const there = (h, k) => h < g || (h === g && (!half || q.first[h - 1].includes(k)));
      for (let h = 0; h < 4; h++) {
        L.push({ k: `hd${h}`, t: "text", x: (X(h, 0) + X(h, 7)) / 2, y: 18, s: q.heads[h], c: `is-strong ${h === g && at ? "is-cur" : ""}`, f: 13.5, o: h <= g ? 1 : 0.5 });
        for (let k = 0; k < 8; k++) for (let l = 0; l < 8; l++) if (!there(h, k)) L.push({ k: `s${h}-${k}-${l}`, t: "cell", x: X(h, l), y: Y(k), w: TW - 2, h: 23, r: 5, c: "is-slot" });
      }
      // Each new register reads two registers of the step before. Below them runs the way of the value that the reader follows.
      for (let h = 1; h <= g; h++) q.steps[h - 1].forEach(([, a, b], k) => {
        if (!there(h, k)) return;
        const now = h === g && at > 0 && (half || !q.first[h - 1].includes(k));
        [a, b].forEach((from, i) => L.push({ k: `w${h}-${k}-${i}`, t: "line", x: X(h - 1, 7) + 12, y: Y(from), x2: X(h, 0) - 42, y2: Y(k), c: now ? "is-cur" : "", o: now ? 1 : 0.45, time: 0.3 }));
      });
      for (let h = 1; h <= g; h++) { const to = place(h, follow), from = place(h - 1, follow); if (there(h, to[0])) L.push({ k: `fw${h}-${follow.join("")}`, t: "line", x: X(h - 1, from[1]) + 9, y: Y(from[0]), x2: X(h, to[1]) - 9, y2: Y(to[0]), c: `is-c${follow[0]} is-bold` }); }
      for (let h = 0; h < 4; h++) for (let k = 0; k < 8; k++) L.push({ k: `n${h}-${k}`, t: "cell", x: X(h, 0) - 26, y: Y(k), w: 31, h: 17, r: 4, s: q.names[h] === "in" ? `row${k}` : `${q.names[h]}${k}`, f: 10.5, c: "is-mono bd-flat", o: there(h, k) ? 1 : 0.4, g: 0 });
      for (let h = 0; h <= g; h++) for (let k = 0; k < 8; k++) {
        if (!there(h, k)) continue;
        for (let l = 0; l < 8; l++) {
          const v = grids[h][k][l], me = same(v, follow), from = h ? place(h - 1, v) : null, now = h === g && at > 0 && (half || !q.first[h - 1].includes(k));
          L.push({ k: `v${h}-${v.join("")}`, t: "cell", x: X(h, l), y: Y(k), w: TW - 2, h: 23, r: 5, s: v.join(""), f: 11, c: `is-c${v[0]} ${me ? "is-f" : ""} is-mono is-pick`, start: from ? [X(h - 1, from[1]), Y(from[0])] : undefined, delay: now ? 0.05 * (k % 2) + 0.03 * l : 0, g: me && now ? 0.3 : 0, z: me ? 0.5 : 0.15, say: `row ${v[0]}, column ${v[1]}` });
        }
      }
      // The two ports with shuffle units: one place for each cycle.
      const cw = 21, px = (c) => 98 + cw * c, busy = [0, 0];
      ["port 5", "port 1"].forEach((s, p) => { L.push({ k: `pn${p}`, t: "text", x: px(0) - 18, y: 312 + 22 * p, a: "end", s, c: "is-strong", f: 12.5 }); for (let c = 0; c < 16; c++) L.push({ k: `ps${p}-${c}`, t: "cell", x: px(c), y: 312 + 22 * p, w: cw - 3, h: 17, r: 4, c: "is-slot" }); });
      q.steps.forEach((step, h) => step.forEach(([, , , port], k) => { if (port < 0 || !there(h + 1, k)) return; const c = busy[port]++ + (port ? 3 : 0), now = h + 1 === g && (half || !q.first[h].includes(k)); L.push({ k: `p${h}-${k}`, t: "cell", x: px(c), y: 312 + 22 * port, w: cw - 3, h: 17, r: 4, c: now ? "is-cur is-f" : "is-cur", g: 0, start: [X(h + 1, 3.5), Y(k)] }); }));
      L.push({ k: "pc", t: "text", x: px(15) + 18, y: 312, a: "start", s: busy[0] ? plural(busy[0], "cycle") : "", c: "is-code", f: 12.5 });
      // The measured times of the chapter for a block in the L1 cache.
      [["one value at a time", 31, ""], ["three steps", 16, "rows"], ["loads of halves", 11, "halves"]].forEach(([s, n, w], i) => { const y = 304 + 19 * i, on = w === way; L.push({ k: `mn${i}`, t: "text", x: 672, y, a: "end", s, c: on ? "is-strong" : "", f: 12.5 }, { k: `mb${i}`, t: "area", x: 682, y: y - 6, w: 4.7 * n, h: 12, r: 4, c: on ? "is-cur bd-solid" : "is-c7", g: 0 }, { k: `mv${i}`, t: "text", x: 690 + 4.7 * n, y, a: "start", s: String(n), c: "is-code", f: 12.5 }); });
      L.push({ k: "mh", t: "text", x: 672, y: 285, a: "end", s: "measured cycles", f: 12 });
      board.draw(L, instant);
      board.follow(at ? X(g, 0) - 40 : 100, instant);
      code.set(at ? q.lines[g - 1] : []);
      ui.setCaption(q.say[at]);
    }
    build();
    const player = new Player(fig, { frames: range(7, (i) => ({ hold: i % 2 ? 1.3 : 1 })), interval: 2700, say: (f, i) => WAYS[way].say[i], apply: (f, i, instant) => draw(i, instant) });
    tools(ui).toggle("Registers", [["rows", "Load whole rows"], ["halves", "Load halves of two rows"]], way, (k) => { way = k; build(); player.go(0, true); player.play(); });
    board.pick((key) => { const m = /^v\d-(\d)(\d)$/.exec(key); if (m) { follow = [+m[1], +m[2]]; draw(player.i); } });
    player.playWhenVisible();
  });

  /* ------------------------------------------------- a transpose, row by row and in blocks */
  register("transpose-blocks", (fig) => {
    // A small cache for the lines of the output: 20 lines of 16 values, and the line that was used least recently goes out. A miss takes as long as 4 hits.
    const N = 48, LINE = 16, CACHE = 20, MISS = 4, ALL = N * N, END = MISS * ALL, SIZES = [4, 8, 16, 24];
    const W = 880, H = 386, P = 4.12, SIDE = P * N, OX = [[8, 222], [460, 674]], OY = 46;
    function walk(b) {
      const cache = [], slot = new Map(), free = range(CACHE).reverse(), q = { b, r: [], c: [], hit: [], t: [], put: [], misses: 0 };
      let t = 0;
      for (let rb = 0; rb < N; rb += b) for (let cb = 0; cb < N; cb += b) for (let r = rb; r < rb + b; r++) for (let c = cb; c < cb + b; c++) {
        const line = c * (N / LINE) + Math.floor(r / LINE), at = cache.indexOf(line), hit = at >= 0;      // out[c][r]
        if (hit) cache.splice(at, 1);
        else { q.misses++; if (cache.length === CACHE) { const old = cache.shift(); free.push(slot.get(old)); slot.delete(old); } const s = free.pop(); slot.set(line, s); q.put.push([q.r.length, s, line]); }
        cache.push(line); t += hit ? 1 : MISS;
        q.r.push(r); q.c.push(c); q.hit.push(hit); q.t.push(t);
      }
      return q;
    }
    const rows = walk(N), FRAMES = [0, 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 40, 48, 50, 52, 56, 64, 72, 80, 96];
    while (FRAMES[FRAMES.length - 1] < ALL) FRAMES.push(Math.min(ALL, FRAMES[FRAMES.length - 1] + 104));
    let size = 16, loops = [rows, walk(size)];
    const ui = frame(fig, { title: "The writes of a transpose in a small cache" });
    const board = new Board(ui, W, H, { min: 700 });
    const FAINT = "color-mix(in srgb, var(--vz-c7) 34%, transparent)";
    const clouds = [0, 1].map((k) => [["var(--vz-c5)"], ["var(--vz-ok)", "var(--vz-bad)"]].map((colours, m) => new Points(board, [OX[k][m], OY, SIDE, SIDE], { palette: [FAINT, ...colours], size: 3.5, arc: 0, under: true })));
    function cloud(k) {
      const q = loops[k], arrays = () => ({ x: new Float32Array(ALL), y: new Float32Array(ALL), c: new Uint8Array(ALL), at: new Float32Array(ALL), was: { c: new Uint8Array(ALL) } }), inn = arrays(), out = arrays();
      for (let i = 0; i < ALL; i++) {
        const r = q.r[i], c = q.c[i], a = r * N + c, b = c * N + r, t = q.t[i] / END;
        inn.x[a] = (c + 0.5) / N; inn.y[a] = (r + 0.5) / N; inn.c[a] = 1; inn.at[a] = t;
        out.x[b] = (r + 0.5) / N; out.y[b] = (c + 0.5) / N; out.c[b] = q.hit[i] ? 1 : 2; out.at[b] = t;
      }
      clouds[k][0].set(inn); clouds[k][1].set(out);
    }
    // How many writes are done at a moment, how many of them were misses, and which lines are in the cache.
    function state(k, t) {
      const q = loops[k], lines = new Array(CACHE).fill(-1);
      let n = 0;
      while (n < ALL && q.t[n] <= t + 1e-9) n++;
      let misses = 0;
      for (const [i, s, line] of q.put) { if (i >= n) break; lines[s] = line; misses++; }
      return { n, misses, lines, t: Math.min(t, q.t[ALL - 1]) };
    }
    function draw(at, instant) {
      const L = [], now = FRAMES[at] * MISS, st = [state(0, now), state(1, now)];
      [0, 1].forEach((k) => {
        const [ix, ox] = OX[k], b = loops[k].b, q = st[k];
        L.push({ k: `h${k}`, t: "text", x: (ix + ox + SIDE) / 2, y: 12, s: k ? `in blocks of ${b} × ${b}` : "row by row", c: "is-strong", f: 14.5 });
        L.push({ k: `hi${k}`, t: "text", x: ix + SIDE / 2, y: 33, s: "read the input", f: 12.5 }, { k: `ho${k}`, t: "text", x: ox + SIDE / 2, y: 33, s: "write the output", f: 12.5 });
        for (const x of [ix, ox]) {
          L.push({ k: `a${k}-${x}`, t: "area", x: x - 3, y: OY - 3, w: SIDE + 6, h: SIDE + 6, r: 6, c: "is-line", g: 0 });
          if (k) for (let v = b; v < N; v += b) L.push({ k: `gx${x}-${v}`, t: "line", x: x + P * v, y: OY - 2, x2: x + P * v, y2: OY + SIDE + 2, c: "is-hair is-axis" }, { k: `gy${x}-${v}`, t: "line", x: x - 2, y: OY + P * v, x2: x + SIDE + 2, y2: OY + P * v, c: "is-hair is-axis" });
        }
        q.lines.forEach((line, s) => { if (line < 0 || q.n === ALL) return; L.push({ k: `f${k}-${s}`, t: "area", x: ox + P * LINE * (line % (N / LINE)), y: OY + P * Math.floor(line / (N / LINE)), w: P * LINE, h: P, r: 1.5, c: "is-cur is-line", g: 0, time: 0.12 }); });
        const y = OY + SIDE + 24;
        L.push({ k: `m${k}`, t: "text", x: (ix + ox + SIDE) / 2, y, s: `${comma(q.misses)} misses in ${comma(q.n)} writes`, c: `is-num ${q.n === ALL ? (k && loops[1].misses < ALL ? "is-ok" : "is-bad") : ""}`, f: 15 });
      });
      // The time of both loops on one axis.
      const tx = 92, tw = 318;
      L.push({ k: "tn", t: "text", x: tx, y: 294, a: "start", s: "time", f: 12.5 });
      [["row by row", "is-c0"], ["in blocks", "is-c5"]].forEach(([s, c], k) => { const y = 314 + 25 * k, w = Math.max(1, (tw * st[k].t) / END); L.push({ k: `t${k}`, t: "text", x: tx - 12, y, a: "end", s, c: "is-strong", f: 12.5 }, { k: `ts${k}`, t: "area", x: tx, y: y - 8, w: tw, h: 16, r: 4, c: "is-slot" }, { k: `tb${k}`, t: "area", x: tx, y: y - 8, w, h: 16, r: 4, c: `${c} bd-solid`, g: 0, time: 0.24, ease: "lin" }); });
      // The misses for each size of a block.
      const bx = 520, bw = 66, base = 354, tall = 46, all = [...SIZES, N];
      L.push({ k: "bn", t: "text", x: 460, y: 294, a: "start", s: "misses for each size of a block", f: 12.5 });
      all.forEach((b, i) => { const m = MISSES[b], x = bx + bw * i, on = b === size, h = Math.max(2, (tall * m) / ALL); L.push({ k: `b${b}`, t: "area", x: x - 20, y: base - h, w: 40, h, r: 3, c: on ? "is-c5 bd-solid" : b === N ? "is-c0" : "is-c7", g: 0 }, { k: `bv${b}`, t: "text", x, y: base - h - 9, s: comma(m), c: "is-code", f: 12 }, { k: `bt${b}`, t: "text", x, y: base + 15, s: b === N ? "row by row" : `${b} × ${b}`, c: on ? "is-strong" : "", f: 12.5 }); });
      SIZES.forEach((b, i) => L.push({ k: `pick${b}`, t: "area", x: bx + bw * i - 30, y: 302, w: 60, h: 78, r: 5, c: "is-soft is-pick", o: 0.01, say: `blocks of ${b} by ${b}` }));
      board.draw(L, instant);
      board.follow(at < 20 ? 0 : W, instant);
      ui.setCaption(say(null, at));
    }
    function say(f, at) {
      const n = FRAMES[at], b = size, per = MISSES[b] / (ALL / LINE), over = loops[1].t[ALL - 1] <= n * MISS;
      if (!n) return `Two loops transpose the same matrix of ${N} × ${N} values. A line of the output contains ${LINE} values. In this model, the cache has room for ${CACHE} such lines (blue), and a miss takes as long as ${MISS} hits.`;
      if (n <= N) return "The left loop reads a whole row, but it must write every value to another row of the output. Every write therefore requires a new line, and **all of them are misses** (red).";
      if (n <= 2 * N) return `For the second row, the left loop returns to the same ${N} lines. However, the cache only has room for ${CACHE} of them, and the lines are gone again.`;
      if (!over) return b === 16 ? "The right loop finishes one block before it starts the next one. Since the 16 lines of a block stay in the cache, **only the first write to a line is a miss**."
        : b < 16 ? `The right loop finishes one block before it starts the next one. However, a block only uses ${b} of the ${LINE} values in a line. When the loop comes back for the others, the line is gone.`
        : `A block of ${b} × ${b} requires ${b} lines at once, which is more than the cache can hold. The writes are misses again.`;
      if (n < ALL) return "The loop with blocks is finished, while the other one still has a long way to go.";
      return b === 24 ? "The blocks are too large for the cache and don't help at all. Both loops have a miss for every value."
        : `Row by row, every single write was a miss. In blocks of ${b} × ${b}, there ${per === 1 ? "is just one miss" : `are ${per} misses`} for every line of the output. **Both loops do the same work, merely in a different order.**`;
    }
    const MISSES = Object.fromEntries([...SIZES, N].map((b) => [b, walk(b).misses]));
    cloud(0); cloud(1);
    let last = -1;
    const player = new Player(fig, { frames: FRAMES.map((n) => ({ hold: n === 0 ? 11 : n < 5 ? 2.2 : n === 48 || n === 96 ? 4 : n < 96 ? 1.5 : 1 })), interval: 300, say, apply: (f, i, instant) => { draw(i, instant); board.clock((FRAMES[i] * MISS) / END, instant || i !== last + 1 ? 0 : 0.3); last = i; } });
    const choose = (b) => { size = b; loops = [rows, walk(b)]; cloud(1); T.set(b); player.go(0, true); player.play(); };
    const T = tools(ui).toggle("Size of a block", SIZES.map((b) => [b, `${b} × ${b}`]), size, choose);
    board.pick((key) => { const m = /^pick(\d+)$/.exec(key); if (m) choose(+m[1]); });
    player.playWhenVisible();
  });

  /* --------------------------------------------- where the slots of a core go */
  register("topdown-slots", (fig) => {
    /* A small core: 4 micro-ops can enter its window in each cycle, the window has 36 places, and the micro-ops leave it in order. A micro-op runs
       when its inputs are ready. After a wrong guess the younger ones are thrown away, and the front end needs 6 cycles to start again. Each slot of
       a cycle is counted by the rules of the top-down method: S after a wrong guess, B if the window is full, F if there is nothing to deliver, else R. */
    const WIDTH = 4, ROOM = 36, AGAIN = 6, CYCLES = 40, WARM = 60;
    function core(source) {
      const next = source(), win = [], end = [], frames = [];
      let id = 0, wait = 0, back = 0, wrong = false, queue = [];
      for (let c = -WARM; c < CYCLES; c++) {
        const out = [];
        while (win.length && out.length < 8 && win[0].end <= c) out.push(win.shift());
        const bad = [...out, ...win].find((q) => q.miss && !q.known && q.end <= c);
        let lost = [];
        if (bad) { bad.known = true; lost = win.splice(win.indexOf(bad) + 1); wrong = false; back = AGAIN; }
        for (const q of win) if (q.start === undefined && q.deps.every((d) => end[d] <= c)) { q.start = c; q.end = end[q.id] = c + q.lat; }
        const slots = range(WIDTH, () => {
          if (back) return { c: "S" };
          if (win.length >= ROOM) return { c: "B" };
          if (wait) return { c: "F" };
          if (!wrong && !queue.length) queue = next(id);
          const q = wrong ? { s: "LSSkib"[id % 6], lat: 3, deps: [], lost: true } : queue.shift();
          q.id = id++; win.push(q);
          if (q.miss) wrong = true;
          if (q.fetch) wait = q.fetch;
          return { c: q.lost ? "S" : "R", id: q.id };
        });
        const state = { slots, out: out.map((q) => q.id), lost: lost.map((q) => q.id), again: back > 0, work: out.reduce((n, q) => n + (q.work || 0), 0), first: win[0] && win[0].s === "L" && win[0].end > c + 3,
          win: win.map((q) => { const late = q.start === undefined ? q.deps.filter((d) => !(end[d] <= c)).pop() : undefined; return { id: q.id, s: q.s, now: q.start === undefined ? "wait" : q.end > c ? "run" : "done", late }; }) };
        if (back) back--; else if (wait) wait--;
        if (c >= -1) frames.push(state);
      }
      return frames;
    }
    // The programs. A round of the loop is a list of micro-ops: a letter, a latency, and the numbers of the micro-ops that it needs.
    const sum = (chains, load, values) => () => {
      const last = [];
      let index;
      return (id) => {
        const q = [], add = (m) => q.push(m) + id - 1;
        for (let k = 0; k < chains; k++) { const l = add({ s: "L", lat: load, deps: [] }); last[k] = add({ s: "+", lat: 2, deps: last[k] === undefined ? [l] : [l, last[k]], work: values }); }
        index = add({ s: "i", lat: 1, deps: index === undefined ? [] : [index] });
        add({ s: "b", lat: 1, deps: [index] });
        return q;
      };
    };
    const partition = (branch) => () => {
      const r = rng(5);
      let index, k;
      return (id) => {
        const q = [], add = (s, lat, deps, more) => q.push({ s, lat, deps, ...more }) + id - 1, x = add("L", 5, []);
        if (branch) { add("?", 1, [x], { miss: r() < 0.5 }); for (const s of "LSSk") add(s, 1, []); }
        else { add("L", 5, []); const less = add("<", 1, [x]); k = add("k", 1, k === undefined ? [less] : [less, k]); for (const s of "SSmmm") add(s, 1, []); }
        index = add("i", 1, index === undefined ? [] : [index]);
        add("b", 1, [index], { work: 1 });
        return q;
      };
    };
    const code = (profile) => () => {
      const r = rng(3);
      let n = 0, due = 8;
      return (id) => range(20, (k) => { const q = { s: k === 19 ? "b" : "o", lat: k % 4 ? 1 : 5, deps: k % 3 === 1 ? [id + k - 1] : [], work: k === 19 ? 1 : 0 }; if (++n >= due) { q.fetch = profile ? 2 : 3; due = n + (profile ? 50 + Math.floor(r() * 20) : 6 + Math.floor(r() * 9)); } return q; });
    };
    const PROGRAM = {
      chain: { run: [sum(1, 5, 8), sum(4, 5, 8)], unit: "values added", main: "B",
        first: ["This is the sum with one accumulator: a load (L), an addition (+), the index (i) and a branch (b) per round. The curved lines show that every addition waits for the one before it.", "With four accumulators, an addition only waits for the last one of its own chain. In the meantime, three others can run."],
        during: ["The chain of additions is too slow. The window fills up, and a new micro-op can only enter when an old one leaves.", "The window never fills up, and all 4 slots receive a micro-op in every cycle."],
        last: ["The adders are free, but the chain must wait for its own results (**core bound**). More accumulators help here (task 3).", "The loop adds 3.2 times as many values in the same time."] },
      branch: { run: [partition(true), partition(false)], unit: "values moved", main: "S",
        first: ["This is a partition of random data. The branch (?) depends on a value that is still being loaded, and the core must guess where the program goes next.", "This partition has no branch. It requires 11 micro-ops per value rather than 8, but there's nothing to guess any more."],
        during: ["The window fills up again. Since the data is random, about every second guess is wrong, and most of this work will be thrown away as well.", "Every micro-op is useful, and all 4 slots receive one in every cycle."],
        last: ["They are lost whenever the core has guessed wrong. In this case, we should remove the branch (task 4).", "The program executes more instructions per value, but in this model, it's still 3 times as fast."] },
      memory: { run: [sum(4, 40, 8), sum(4, 5, 8)], unit: "values added", main: "B",
        first: ["This is a sum that jumps through a large array. Every load must wait for the memory, which takes 40 cycles here. On a real machine, it's some hundreds.", "The program now works on one block after the other. Its data is in the cache, and a load takes 5 cycles."],
        during: ["The micro-ops leave the window in order. As long as the oldest one is a load that waits for the memory, the window is full, and nothing can enter.", "The loads are finished in time, and all 4 slots receive a micro-op in every cycle."],
        last: ["The core waits for its data (**memory bound**). Better layouts, blocks and prefetches help here (tasks 5 and 6, week 25).", "The loop contains the same instructions as before, but it no longer has to wait for its data."] },
      code: { run: [code(false), code(true)], unit: "operations", main: "F",
        first: ["This is a large program. Its instructions are spread over the memory, and the next ones are often not in the instruction cache.", "The compiler has built the same program with a profile. The usual path is now a straight line, and the next instructions are nearly always in the cache."],
        during: ["The next instructions are missing time and again. There's plenty of room in the window, but the front end can't deliver anything.", "The front end only has to wait now and then. In most cycles, all 4 slots receive a micro-op."],
        last: ["The window has room, but the front end is too slow. If the compiler has a profile, it can help us here.", "The program executes twice as many operations in the same time."] },
      good: { run: [sum(4, 5, 8), sum(4, 5, 16)], unit: "values added", main: "R",
        first: ["This is a good loop: it has four accumulators, and its data is in the cache.", "The loop now uses AVX-512, with an addition working on 16 values rather than 8."],
        during: ["All 4 slots receive a micro-op in every cycle.", "The slots look the same as before, but there's more work in every addition."],
        last: ["Such a loop only becomes faster if the same work takes fewer instructions.", "In the same slots, the loop now adds twice as many values."] },
    };
    const KIND = [["R", "retiring", "is-ok"], ["S", "bad speculation", "is-bad"], ["F", "front-end bound", "is-c3"], ["B", "back-end bound", "is-c1"]], TONE = Object.fromEntries(KIND.map(([k, , c]) => [k, c]));
    const W = 880, H = 322, X0 = 122, PX = 18.2, XR = X0 + PX * (ROOM - 0.5), CX = (c) => X0 + (PX * ROOM * (c + 0.5)) / CYCLES, CW = (PX * ROOM) / CYCLES, WY = 78, GY = 138;
    let name = "chain", cure = 0, runs = {};
    const frames = () => (runs[`${name}${cure}`] ||= core(PROGRAM[name].run[cure]));
    const ui = frame(fig, { title: "The 4 slots of every cycle" });
    const board = new Board(ui, W, H, { min: 700 });
    function draw(at, instant) {
      const F = frames(), now = F[at], L = [], p = PROGRAM[name], end = at === CYCLES, seen = F.slice(1, at + 1), id = `${name}${cure}`;
      L.push({ k: "fe", t: "text", x: X0 - 16, y: WY - 8, a: "end", s: "front end", c: "is-strong", f: 13 }, { k: "fe2", t: "text", x: X0 - 16, y: WY + 9, a: "end", s: "4 in a cycle", f: 12 });
      L.push({ k: "wn", t: "text", x: X0, y: 14, a: "start", s: "window", c: "is-strong", f: 13 }, { k: "re", t: "text", x: XR + 24, y: WY, a: "start", s: "retire", c: "is-strong", f: 13 });
      [["is-cur is-f", "runs"], ["is-ok", "finished"], ["", "waits"]].forEach(([c, s], i) => L.push({ k: `lg${i}`, t: "cell", x: X0 + 74 + 82 * i, y: 14, w: 11, h: 15, r: 3, c: `${c} bd-flat`, g: 0 }, { k: `lt${i}`, t: "text", x: X0 + 84 + 82 * i, y: 14, a: "start", s, f: 12 }));
      for (let i = 0; i < ROOM; i++) L.push({ k: `ws${i}`, t: "cell", x: XR - PX * i, y: WY, w: PX - 2.5, h: 28, r: 4, c: "is-slot" });
      // What each waiting micro-op needs, and the window itself: the oldest micro-op is on the right.
      const place = new Map(now.win.map((q, i) => [q.id, XR - PX * i]));
      for (const q of now.win) if (q.late !== undefined && place.has(q.late)) { const a = place.get(q.late), b = place.get(q.id), d = a - b; L.push({ k: `${id}l${q.id}`, t: "line", x: a, y: WY - 15, x2: b, y2: WY - 15, q: [(a + b) / 2, WY - 17 - Math.min(44, 9 + 0.34 * d)], c: "", o: 0.85, time: 0.25 }); }
      for (const q of now.win) L.push({ k: `${id}u${q.id}`, t: "cell", x: place.get(q.id), y: WY, w: PX - 2.5, h: 28, r: 4, s: q.s, f: 12, c: `is-mono ${q.now === "run" ? "is-cur is-f" : q.now === "done" ? "is-ok" : ""}`, g: 0, start: [X0 - 46, WY] });
      for (const u of now.out) L.push({ k: `${id}u${u}`, t: "cell", x: XR + 46, y: WY, w: PX - 2.5, h: 28, r: 4, c: "is-ok", o: 0, g: 0 });
      for (const u of now.lost) L.push({ k: `${id}u${u}`, t: "cell", x: X0 + PX * (u % 14), y: GY - 10, w: PX - 2.5, h: 28, r: 4, c: "is-bad is-f", o: 0, g: 0 });
      // The slots. A micro-op of a wrong path looks like all others until the core knows it.
      const gone = new Set(seen.flatMap((q) => q.lost)), left = new Set(seen.flatMap((q) => q.out));
      L.push({ k: "sn", t: "text", x: X0 - 16, y: GY + 23, a: "end", s: "4 slots in", c: "is-strong", f: 13 }, { k: "sn2", t: "text", x: X0 - 16, y: GY + 40, a: "end", s: "each cycle", c: "is-strong", f: 13 });
      const n = { R: 0, S: 0, F: 0, B: 0 };
      for (let c = 0; c < CYCLES; c++) for (let s = 0; s < WIDTH; s++) {
        const q = c < at ? F[c + 1].slots[s] : null, y = GY + 21 * s;
        if (!q) { L.push({ k: `s${c}-${s}`, t: "cell", x: CX(c), y, w: CW - 2, h: 18, r: 4, c: "is-slot" }); continue; }
        const kind = q.c === "S" && q.id !== undefined && !gone.has(q.id) && !end ? "R" : q.c;
        n[kind]++;
        L.push({ k: `s${c}-${s}`, t: "cell", x: CX(c), y, w: CW - 2, h: 18, r: 4, s: kind, f: 10.5, c: `is-mono ${TONE[kind]} ${kind === "S" || (kind === "R" && left.has(q.id)) ? "is-f" : ""} bd-flat`, o: q.id === undefined ? 0.75 : 1, g: c === at - 1 && !end && kind !== "R" ? 0.3 : 0 });
      }
      for (const c of [0, 10, 20, 30, 40]) L.push({ k: `x${c}`, t: "text", x: X0 + CW * c, y: GY + 86, s: String(c), c: "is-tick" });
      // The four classes as parts of all slots.
      const total = Math.max(1, at * WIDTH), full = PX * ROOM;
      let x = X0;
      L.push({ k: "bs", t: "area", x: X0, y: 252, w: full, h: 22, r: 5, c: "is-slot" }, { k: "bn", t: "text", x: X0 - 16, y: 263, a: "end", s: "all slots", c: "is-strong", f: 13 });
      KIND.forEach(([k, s, c], i) => {
        const w = (full * n[k]) / total;
        L.push({ k: `b${k}`, t: "area", x, y: 252, w: Math.max(0.01, w), h: 22, r: 4, c: `${c} bd-solid`, o: n[k] ? 1 : 0, g: 0 });
        x += w;
        const lx = X0 + [0, 138, 312, 486][i], big = end && k === p.main;
        L.push({ k: `d${k}`, t: "cell", x: lx + 8, y: 298, w: 16, h: 17, r: 4, s: k, f: 11, c: `is-mono ${c} is-f bd-flat`, g: 0 }, { k: `t${k}`, t: "text", x: lx + 22, y: 298, a: "start", s: `${s} ${Math.round((100 * n[k]) / total)} %`, c: big ? "is-strong" : "", f: 13 });
      });
      const work = seen.reduce((a, q) => a + q.work, 0), useful = seen.reduce((a, q) => a + q.out.length, 0) / Math.max(1, at);
      L.push({ k: "ipc", t: "text", x: XR + 24, y: GY + 20, a: "start", s: at ? useful.toFixed(1) : "0", c: "is-num is-strong", f: 21 }, { k: "ipc2", t: "text", x: XR + 24, y: GY + 40, a: "start", s: "micro-ops", f: 12 }, { k: "ipc3", t: "text", x: XR + 24, y: GY + 55, a: "start", s: "in a cycle", f: 12 });
      L.push({ k: "wk", t: "text", x: XR + 24, y: 259, a: "start", s: comma(work), c: `is-num is-strong ${end && cure ? "is-ok" : ""}`, f: 21 }, { k: "wk2", t: "text", x: XR + 24, y: 280, a: "start", s: p.unit, f: 12 });
      board.draw(L, instant);
      board.follow(at ? CX(Math.min(at, CYCLES - 1)) : 0, instant);
      ui.setCaption(say(null, at));
    }
    function say(f, at) {
      const F = frames(), now = F[at], p = PROGRAM[name], guess = name === "branch" && !cure, wrong = F.findIndex((q) => q.lost.length);
      if (!at || (guess && at < wrong)) return p.first[cure];
      if (at === CYCLES) { const all = F.slice(1).flatMap((q) => q.slots), part = all.filter((q) => q.c === p.main).length / all.length; return `**${Math.round(100 * part)} % of the slots are ${KIND.find(([k]) => k === p.main)[1]}.** ${p.last[cure]}`; }
      if (guess && at === wrong) return `The branch is finished, and the guess was **wrong**. The core throws away the ${now.lost.length} micro-ops that came after it.`;
      if (guess && F.slice(wrong, at + 1).every((q) => q.lost.length || q.again)) return "The front end must start again at the right place. This takes some cycles, in which the slots stay empty.";
      return p.during[cure];
    }
    const player = new Player(fig, { frames: range(CYCLES + 1, (i) => ({ hold: i === 0 ? 11 : i < 5 ? 2.5 : 1 })), interval: 460, say, apply: (f, i, instant) => draw(i, instant) });
    const T = tools(ui), show = () => { player.go(0, true); player.play(); };
    T.toggle("Program", [["chain", "A chain"], ["branch", "A random branch"], ["memory", "Waits for memory"], ["code", "Too much code"], ["good", "A good loop"]], name, (k) => { name = k; cure = 0; V2.set("0"); show(); });
    const V2 = T.toggle("Version", [["0", "As it is"], ["1", "After a change"]], "0", (k) => { cure = +k; show(); });
    player.playWhenVisible();
  });

  /* --------------------------------------------------------------- the roofline */
  register("roofline", (fig) => {
    // Measured on 256 MB of values: the peak in GFLOP/s, the memory in GB/s, and the GFLOP/s of the polynomial for each degree.
    const DEGREE = [1, 2, 4, 8, 16, 32, 64], BYTES = 12, ONE_CHAIN = 0.28;
    const RUN = {
      1: { peak: 123, mem: 14, got: [2.2, 4.4, 8.4, 17.5, 34.9, 72.8, 98.6] },
      2: { peak: 246, mem: 28, got: [4.3, 8.7, 16.6, 34.9, 68.9, 140.1, 197.0] },
      4: { peak: 491, mem: 53.9, got: [8.4, 17.2, 32.7, 70.2, 136.6, 276.6, 392.7] },
    };
    const W = 880, H = 380, ops = (i) => 2 * DEGREE[i], per = (i) => ops(i) / BYTES, roof = (m, x) => Math.min(m.peak, x * m.mem);
    let threads = "4";
    const ui = frame(fig, { title: "The roofline of a polynomial" });
    const board = new Board(ui, W, H, { min: 700 });
    const A = chart({ x: 58, y: 34, w: 520, h: 284, xs: [0.1, 100], ys: [1, 1000], logx: true, logy: true, xt: [0.1, 1, 10, 100], yt: [1, 10, 100, 1000], yf: comma, xname: "operations for each byte", yname: "GFLOP/s" });
    const roofLines = (k, m, on) => { const x = m.peak / m.mem; return [
      { k: `${k}-m`, t: "line", x: A.X(0.1), y: A.Y(0.1 * m.mem), x2: A.X(x), y2: A.Y(m.peak), c: on ? "is-c5 is-wide" : "is-c7", o: on ? 1 : 0.4 },
      { k: `${k}-p`, t: "line", x: A.X(x), y: A.Y(m.peak), x2: A.X(100), y2: A.Y(m.peak), c: on ? "is-c0 is-wide" : "is-c7", o: on ? 1 : 0.4 }]; };
    function draw(at, instant) {
      const L = [...A.shapes], m = RUN[threads], x = per(at), g = m.got[at], top = roof(m, x), mem = BYTES / m.mem, cpu = ops(at) / m.peak, byMem = mem > cpu, took = ops(at) / g, ridge = m.peak / m.mem;
      for (const t of ["1", "2", "4"]) if (t !== threads) L.push(...roofLines(`r${t}`, RUN[t], false), { k: `rt${t}`, t: "text", x: A.X(100) + 7, y: A.Y(RUN[t].peak), a: "start", s: t === "1" ? "1 thread" : `${t} threads`, f: 11.5, o: 0.8 });
      L.push(...roofLines("now", m, true));
      L.push({ k: "lp", t: "text", x: A.X(100) - 4, y: A.Y(m.peak) - 15, a: "end", s: `the cores: ${m.peak} GFLOP/s`, c: "is-strong is-c0", f: 13.5 }, { k: "lm", t: "text", x: A.X(0.125), y: A.Y(170), a: "start", s: `the memory: ${Math.round(m.mem)} GB/s`, c: "is-strong is-c5", f: 13.5 });
      // The loop: from the axis to the measured speed, and the rest up to the roof.
      L.push({ k: "up", t: "line", x: A.X(x), y: A.Y(1), x2: A.X(x), y2: A.Y(g), c: "is-dash" }, { k: "gap", t: "line", x: A.X(x), y: A.Y(g), x2: A.X(x), y2: A.Y(top), c: "is-bad is-bold" });
      DEGREE.forEach((d, i) => { if (i !== at) L.push({ k: `d${i}`, t: "dot", x: A.X(per(i)), y: A.Y(m.got[i]), r: 5.5, c: "is-pick", o: 0.9, g: 0, say: `degree ${d}` }); });
      if (at === DEGREE.length - 1 && threads === "4") L.push({ k: "one", t: "dot", x: A.X(x), y: A.Y(ONE_CHAIN * top), r: 6, c: "is-ghost", g: 0 }, { k: "onet", t: "text", x: A.X(x) + 12, y: A.Y(ONE_CHAIN * top) - 9, a: "start", s: "one chain", f: 12.5 });
      L.push({ k: "me", t: "dot", x: A.X(x), y: A.Y(g), r: 8.5, c: "is-ok is-f is-grab", g: 0.3, say: `the loop, degree ${DEGREE[at]}` });
      L.push({ k: "met", t: "text", x: A.X(x) + 8, y: A.Y(1) - 13, a: "start", s: `degree ${DEGREE[at]}`, c: "is-strong", f: 13.5 });
      // The same loop as times: it needs at least the longer one of the two.
      const bx = 658, bw = 200, longest = Math.max(...range(DEGREE.length, (i) => ops(i) / m.got[i])), w = (t) => Math.max(1.5, (bw * t) / longest), ns = (t) => `${t.toFixed(t < 0.1 ? 3 : 2)} ns`, end = bx + w(Math.max(mem, cpu));
      L.push({ k: "tn", t: "text", x: bx, y: 40, a: "start", s: "time for one value", c: "is-strong", f: 14 });
      [["memory: 12 bytes", mem, "is-c5", byMem], [`cores: ${ops(at)} operations`, cpu, "is-c0", !byMem], ["measured", took, "is-ok", true]].forEach(([s, t, c, on], i) => {
        const y = 86 + 76 * i;
        L.push({ k: `bt${i}`, t: "text", x: bx, y: y - 19, a: "start", s, f: 13 }, { k: `bv${i}`, t: "text", x: bx + bw, y: y - 19, a: "end", s: ns(t), c: "is-code is-strong", f: 13 });
        L.push({ k: `bs${i}`, t: "area", x: bx, y: y - 8, w: bw, h: 22, r: 5, c: "is-slot" }, { k: `bb${i}`, t: "area", x: bx, y: y - 8, w: w(t), h: 22, r: 5, c: `${c} ${on ? "bd-solid" : ""}`, g: 0 });
      });
      for (const i of [0, 1, 2]) L.push({ k: `lim${i}`, t: "line", x: end, y: 77 + 76 * i, x2: end, y2: 102 + 76 * i, c: "is-bold" });
      L.push({ k: "limt", t: "text", x: bx, y: 288, a: "start", s: `the roof: ${byMem ? "the memory" : "the cores"}`, f: 13 });
      L.push({ k: "sh", t: "text", x: bx, y: 314, a: "start", s: `${Math.round((100 * g) / top)} % of the roof`, c: "is-num is-ok", f: 19 });
      board.draw(L, instant);
      board.follow(A.X(x), instant);
      ui.setCaption(say(null, at));
    }
    function say(f, at) {
      const m = RUN[threads];
      if (!at) return `A polynomial of degree 1 performs 2 operations per value and moves ${BYTES} bytes. The cores finish their part much faster than the memory, which means that **the memory is the limit**.`;
      if (BYTES / m.mem <= ops(at) / m.peak) return `With degree ${DEGREE[at]}, **the cores are the limit**: the loop is now under the flat part of the roof. More threads and better instructions help here.${threads === "4" ? ` With a single chain, it only reached ${Math.round(100 * ONE_CHAIN)} %.` : ""}`;
      return at < 3 ? `A higher degree means more operations for the same ${BYTES} bytes. The loop still doesn't take any longer, since the cores were only waiting for the memory anyway.`
        : "The memory is still the limit. The loop has almost reached the roof, and faster instructions would hardly help.";
    }
    const player = new Player(fig, { frames: DEGREE.map((_, i) => ({ hold: i === 0 || i === DEGREE.length - 1 ? 2 : 1 })), interval: 2600, say, apply: (f, i, instant) => draw(i, instant) });
    tools(ui).toggle("Threads", [["1", "1"], ["2", "2"], ["4", "4"]], threads, (k) => { threads = k; draw(player.i); });
    const near = (x) => { let best = 0; DEGREE.forEach((_, i) => { if (Math.abs(A.X(per(i)) - x) < Math.abs(A.X(per(best)) - x)) best = i; }); return best; };
    board.drag((key, x) => { if (key !== "me") return; player.pause(); const i = near(x); if (i !== player.i) player.go(i); });
    board.pick((key) => { const q = /^d(\d)$/.exec(key); if (q) { player.pause(); player.go(+q[1]); } });
    player.playWhenVisible();
  });

})();
