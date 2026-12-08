import{a as oe$1,i as ie$1,n as Gt$1,r as Ht$1,t as B}from"./chunk-BpH-R3kB.js";import{n as o}from"./chunk-DJbUHJo8.js";import{t as w}from"./chunk-BRwozibW.js";import{a as rn,i as or,n as Yn,r as Zn}from"./chunk-DFfEbKon.js";import{t as v}from"./chunk-BKPdFnoU.js";import{C as le$1,D as pn,E as oe$2,M as z,N as zn,O as ss,b as fn,c as On,d as Wi,j as ya,l as Qo,n as Ea,p as Xt,s as Nn,t as s,x as ft,y as fa}from"./chunk-Dfx46P-a.js";import{t as b}from"./chunk-B7kJLB67.js";import"./chunk-B-3PgOLF.js";import{$ as NM,$n as te$1,$t as _M,An as ln,Bn as p,C as EC,Cn as jc,Cr as zi,D as Fc,Dn as kc,Dt as Tr,Er as m,Et as Tm,Fn as nR,Ft as V4,Ht as Y,I as Ih,Jt as Zo,K as Lc,Kn as rc,Ln as ns,Mn as m6,Nt as V,Ot as U,Pn as me$1,Pt as V0,Qn as se$1,Qt as _C,R as It$1,S as E6,Sr as ze$1,St as Sr,Tr as l,U as KR,V as K,W as Ki,X as Mh,Xn as sE,Yt as Zr,Z as Mm,_ as Cr,_n as iC,an as bh,ar as vW,at as Ol,cr as wC,dn as fu,dt as Pp,er as uE,et as Nc,f as Bl,ft as Pr,gr as xh,gt as R0,hr as xe$1,ht as R,i as Ac,in as bM,ir as vM,j as Go,jn as lt,kn as lE,ln as fR,lt as PM,m as CM,mn as gc,mr as xc,nt as Oc,p as Bt,pr as x,q as Lr,qt as Zi,r as AM,rt as Oe$1,sn as du,t as $,tn as aE,tt as Nh,ut as Pc,v as D,vn as iR,vr as yw,vt as Rh,w as EM,wn as je$1,x as E,xn as j,xr as zD,yn as ie$2,yr as z$1,yt as Rs,zt as Wv}from"./main-YMKHSSWX.js";function Gt(i){i||(i=p(ie$2));let a=new R(t=>{if(i.destroyed){t.next();return}return i.onDestroy(t.next.bind(t))});return t=>t.pipe(Zr(a))}function Ht(i,a){let e=!a?.manualCleanup?a?.injector?.get(ie$2)??p(ie$2):null,n=pe(a?.equal),r;a?.requireSync?r=$({kind:0},{equal:n}):r=$({kind:1,value:a?.initialValue},{equal:n});let c,p$1=i.subscribe({next:m=>r.set({kind:1,value:m}),error:m=>{r.set({kind:2,error:m}),c?.()},complete:()=>{c?.()}});if(a?.requireSync&&r().kind===0)throw new D(601,!1);return c=e?.onDestroy(p$1.unsubscribe.bind(p$1)),ze$1(()=>{let m=r();switch(m.kind){case 1:return m.value;case 2:throw m.error;case 0:throw new D(601,!1)}},{equal:a?.equal})}function pe(i=Object.is){return(a,t)=>a.kind===1&&t.kind===1&&i(a.value,t.value)}var be=new E(`MAT_DRAWER_DEFAULT_AUTOSIZE`,{providedIn:`root`,factory:()=>!1});var Jt=new E(`MAT_DRAWER_CONTAINER`);var _t=(()=>{class i extends V4{_platform=p(Lr);_changeDetectorRef=p(Tr);_element=p(se$1);_ngZone=p(K);_isInert=!1;_container=p(Zt);ngAfterContentInit(){this._container._contentMarginChanges.subscribe(()=>this._changeDetectorRef.markForCheck())}_drawerToggled(t){t.opened?this._ngZone.runOutsideAngular(()=>{t._animationEnd.pipe(wC(50),je$1(1)).subscribe(()=>this._updateInert())}):this._updateInert()}_drawerModeChanged(){this._updateInert()}_updateInert(){let t=this._container._isShowingBackdrop();if(t!==this._isInert){let e=this._element.nativeElement;this._isInert=t,t?e.setAttribute(`inert`,`true`):e.removeAttribute(`inert`)}}_shouldBeHidden(){if(this._platform.isBrowser)return!1;let{start:t,end:e}=this._container;return t!=null&&t.mode!==`over`&&t.opened||e!=null&&e.mode!==`over`&&e.opened}static ɵfac=(()=>{let t;return function(n){return(t||(t=zi(i)))(n||i)}})();static ɵcmp=(function(){return Bt({type:i,selectors:[[`mat-drawer-content`]],hostAttrs:[1,`mat-drawer-content`],hostVars:6,hostBindings:function(n,r){n&2&&(Rh(`margin-left`,r._container._contentMargins.left,`px`)(`margin-right`,r._container._contentMargins.right,`px`),Ki(`mat-drawer-content-hidden`,r._shouldBeHidden()))},features:[xh([{provide:V4,useExisting:i}]),Zi],ngContentSelectors:[`*`],decls:1,vars:0,template:function(n,r){n&1&&(kc(),Pc(0))},encapsulation:2})})()}return i})();var Wt=(()=>{class i{_elementRef=p(se$1);_focusTrapFactory=p(fa);_focusMonitor=p(oe$2);_platform=p(Lr);_ngZone=p(K);_renderer=p(lt);_interactivityChecker=p(Nn);_doc=p(j);_isAnimating=!1;_container=p(Jt,{optional:!0});_focusTrap=null;_elementFocusedBeforeDrawerWasOpened=null;_eventCleanups;_isAttached=!1;_anchor=null;get position(){return this._position}set position(t){t=t===`end`?`end`:`start`,t!==this._position&&(this._isAttached&&this._updatePositionInParent(t),this._position=t,this.onPositionChanged.emit())}_position=`start`;get mode(){return this._mode}set mode(t){this._mode=t,this._updateFocusTrapState(),this._modeChanged.next(),this._getContent()?._drawerModeChanged()}_mode=`over`;get disableClose(){return this._disableClose}set disableClose(t){this._disableClose=Wi(t)}_disableClose=!1;get autoFocus(){return this._autoFocus??(this.mode===`side`?`dialog`:`first-tabbable`)}set autoFocus(t){(t===`true`||t===`false`||t==null)&&(t=Wi(t)),this._autoFocus=t}_autoFocus;get opened(){return this._opened()}set opened(t){this.toggle(Wi(t))}_opened=$(!1);_openedVia=null;_animationStarted=new U;_animationEnd=new U;openedChange=new te$1(!0);_openedStream=this.openedChange.pipe(me$1(t=>t),V(()=>{}));openedStart=this._animationStarted.pipe(me$1(()=>this.opened),fu(void 0));_closedStream=this.openedChange.pipe(me$1(t=>!t),V(()=>{}));closedStart=this._animationStarted.pipe(me$1(()=>!this.opened),fu(void 0));_destroyed=new U;onPositionChanged=new te$1;_content;_modeChanged=new U;_injector=p(Y);_changeDetectorRef=p(Tr);constructor(){this.openedChange.pipe(Zr(this._destroyed)).subscribe(t=>{t?(this._elementFocusedBeforeDrawerWasOpened=this._doc.activeElement,this._takeFocus()):this._isFocusWithinDrawer()&&this._restoreFocus(this._openedVia||`program`)}),this._eventCleanups=this._ngZone.runOutsideAngular(()=>{let t=this._renderer,e=this._elementRef.nativeElement;return[t.listen(e,`keydown`,n=>{n.keyCode===27&&!this.disableClose&&!yw(n)&&this._ngZone.run(()=>{this.close(),n.stopPropagation(),n.preventDefault()})}),t.listen(e,`transitionend`,this._handleTransitionEvent),t.listen(e,`transitioncancel`,this._handleTransitionEvent)]}),this._animationEnd.subscribe(()=>{this.openedChange.emit(this.opened)})}_focusByCssSelector(t,e){let n=this._elementRef.nativeElement.querySelector(t);n&&(this._interactivityChecker.isFocusable(n)||(n.tabIndex=-1,this._ngZone.runOutsideAngular(()=>{let r=()=>{c(),p(),n.removeAttribute(`tabindex`)},c=this._renderer.listen(n,`blur`,r),p=this._renderer.listen(n,`mousedown`,r)})),n.focus(e))}_takeFocus(){if(!this._focusTrap)return;let t=this._elementRef.nativeElement;switch(this.autoFocus){case!1:case`dialog`:return;case!0:case`first-tabbable`:Cr(()=>{let e=this._isAnimating?{preventScroll:!0}:void 0;!this._focusTrap.focusInitialElement(e)&&typeof t.focus==`function`&&t.focus(e)},{injector:this._injector});break;case`first-heading`:this._focusByCssSelector(`h1, h2, h3, h4, h5, h6, [role="heading"]`);break;default:this._focusByCssSelector(this.autoFocus)}}_restoreFocus(t){this.autoFocus!==`dialog`&&(this._elementFocusedBeforeDrawerWasOpened?this._focusMonitor.focusVia(this._elementFocusedBeforeDrawerWasOpened,t):this._elementRef.nativeElement.blur(),this._elementFocusedBeforeDrawerWasOpened=null)}_isFocusWithinDrawer(){let t=this._doc.activeElement;return!!t&&this._elementRef.nativeElement.contains(t)}ngAfterViewInit(){this._isAttached=!0,this._position===`end`&&this._updatePositionInParent(`end`),this._platform.isBrowser&&(this._focusTrap=this._focusTrapFactory.create(this._elementRef.nativeElement),this._updateFocusTrapState())}ngOnDestroy(){this._eventCleanups.forEach(t=>t()),this._focusTrap?.destroy(),this._anchor?.remove(),this._anchor=null,this._animationStarted.complete(),this._animationEnd.complete(),this._modeChanged.complete(),this._destroyed.next(),this._destroyed.complete()}open(t){return this.toggle(!0,t)}close(){return this.toggle(!1)}_closeViaBackdropClick(){return this._setOpen(!1,!0,`mouse`)}toggle(t=!this.opened,e){t&&e&&(this._openedVia=e);let n=this._setOpen(t,!t&&this._isFocusWithinDrawer(),this._openedVia||`program`);return t||(this._openedVia=null),n}_setOpen(t,e,n){return t===this.opened?Promise.resolve(t?`open`:`close`):(this._opened.set(t),this._getContent()?._drawerToggled(this),this._container?._transitionsEnabled?this._isAnimating?(this._setIsAnimating(!1),this._simulateAnimation()):(this._setIsAnimating(!0),setTimeout(()=>this._animationStarted.next())):this._simulateAnimation(),this._elementRef.nativeElement.classList.toggle(`mat-drawer-opened`,t),!t&&e&&this._restoreFocus(n),this._changeDetectorRef.markForCheck(),this._updateFocusTrapState(),new Promise(r=>{this.openedChange.pipe(je$1(1)).subscribe(c=>r(c?`open`:`close`))}))}_getContent(){return this._container?._content||this._container?._userContent}_setIsAnimating(t){t!==this._isAnimating&&(this._isAnimating=t,this._elementRef.nativeElement.classList.toggle(`mat-drawer-animating`,t))}_simulateAnimation(){setTimeout(()=>{this._animationStarted.next(),this._animationEnd.next()})}_getWidth(){return this._elementRef.nativeElement.offsetWidth||0}_updateFocusTrapState(){this._focusTrap&&(this._focusTrap.enabled=this.opened&&!!this._container?._isShowingBackdrop())}_updatePositionInParent(t){if(!this._platform.isBrowser)return;let e=this._elementRef.nativeElement,n=e.parentNode;t===`end`?(this._anchor||(this._anchor=this._doc.createComment(`mat-drawer-anchor`),n.insertBefore(this._anchor,e)),n.appendChild(e)):this._anchor&&this._anchor.parentNode.insertBefore(e,this._anchor)}_handleTransitionEvent=t=>{let e=this._elementRef.nativeElement;t.target===e&&this._ngZone.run(()=>{t.type===`transitionend`&&this._setIsAnimating(!1),this._animationEnd.next(t)})};static ɵfac=function(e){return new(e||i)};static ɵcmp=(function(){let t=[`content`];return Bt({type:i,selectors:[[`mat-drawer`]],viewQuery:function(r,c){if(r&1&&Mh(t,5),r&2){let p;Fc(p=jc())&&(c._content=p.first)}},hostAttrs:[1,`mat-drawer`],hostVars:12,hostBindings:function(r,c){r&2&&(Sr(`align`,null)(`tabIndex`,c.mode!==`side`?`-1`:null),Rh(`visibility`,!c._container&&!c.opened?`hidden`:null),Ki(`mat-drawer-end`,c.position===`end`)(`mat-drawer-over`,c.mode===`over`)(`mat-drawer-push`,c.mode===`push`)(`mat-drawer-side`,c.mode===`side`))},inputs:{position:`position`,mode:`mode`,disableClose:`disableClose`,autoFocus:`autoFocus`,opened:`opened`},outputs:{openedChange:`openedChange`,_openedStream:`opened`,openedStart:`openedStart`,_closedStream:`closed`,closedStart:`closedStart`,onPositionChanged:`positionChanged`},exportAs:[`matDrawer`],ngContentSelectors:[`*`],decls:3,vars:0,consts:[[`content`,``],[`cdkScrollable`,``,1,`mat-drawer-inner-container`]],template:function(r,c){r&1&&(kc(),gc(0,`div`,1,0),Pc(2),bh())},dependencies:[V4],encapsulation:2})})()}return i})();var Zt=(()=>{class i{_dir=p(Go,{optional:!0});_element=p(se$1);_ngZone=p(K);_changeDetectorRef=p(Tr);_animationDisabled=z();_transitionsEnabled=!1;_allDrawers;_drawers=new rc;_content;_userContent;get start(){return this._start}get end(){return this._end}get autosize(){return this._autosize}set autosize(t){this._autosize=Wi(t)}_autosize=p(be);get hasBackdrop(){return this._drawerHasBackdrop(this._start)||this._drawerHasBackdrop(this._end)}set hasBackdrop(t){this._backdropOverride=t==null?null:Wi(t)}_backdropOverride=null;backdropClick=new te$1;_start=null;_end=null;_left=null;_right=null;_destroyed=new U;_doCheckSubject=new U;_contentMargins={left:null,right:null};_contentMarginChanges=new U;get scrollable(){return this._userContent||this._content}_injector=p(Y);constructor(){let t=p(Lr),e=p(Rs);this._dir?.change.pipe(Zr(this._destroyed)).subscribe(()=>{this._validateDrawers(),this.updateContentMargins()}),e.change().pipe(Zr(this._destroyed)).subscribe(()=>this.updateContentMargins()),!this._animationDisabled&&t.isBrowser&&this._ngZone.runOutsideAngular(()=>{setTimeout(()=>{this._element.nativeElement.classList.add(`mat-drawer-transition`),this._transitionsEnabled=!0},200)})}ngAfterContentInit(){this._allDrawers.changes.pipe(Zo(this._allDrawers),Zr(this._destroyed)).subscribe(t=>{this._drawers.reset(t.filter(e=>!e._container||e._container===this)),this._drawers.notifyOnChanges()}),this._drawers.changes.pipe(Zo(null)).subscribe(()=>{this._validateDrawers(),this._drawers.forEach(t=>{this._watchDrawerToggle(t),this._watchDrawerPosition(t),this._watchDrawerMode(t)}),(!this._drawers.length||this._isDrawerOpen(this._start)||this._isDrawerOpen(this._end))&&this.updateContentMargins(),this._changeDetectorRef.markForCheck()}),this._ngZone.runOutsideAngular(()=>{this._doCheckSubject.pipe(_C(10),Zr(this._destroyed)).subscribe(()=>this.updateContentMargins())})}ngOnDestroy(){this._contentMarginChanges.complete(),this._doCheckSubject.complete(),this._drawers.destroy(),this._destroyed.next(),this._destroyed.complete()}open(){this._drawers.forEach(t=>t.open())}close(){this._drawers.forEach(t=>t.close())}updateContentMargins(){let t=0,e=0;if(this._left&&this._left.opened){if(this._left.mode==`side`)t+=this._left._getWidth();else if(this._left.mode==`push`){let n=this._left._getWidth();t+=n,e-=n}}if(this._right&&this._right.opened){if(this._right.mode==`side`)e+=this._right._getWidth();else if(this._right.mode==`push`){let n=this._right._getWidth();e+=n,t-=n}}t=t||null,e=e||null,(t!==this._contentMargins.left||e!==this._contentMargins.right)&&(this._contentMargins={left:t,right:e},this._ngZone.run(()=>this._contentMarginChanges.next(this._contentMargins)))}ngDoCheck(){this._autosize&&this._isPushed()&&this._ngZone.runOutsideAngular(()=>this._doCheckSubject.next())}_watchDrawerToggle(t){t._animationStarted.pipe(Zr(this._drawers.changes)).subscribe(()=>{this.updateContentMargins(),this._changeDetectorRef.markForCheck()}),t.mode!==`side`&&t.openedChange.pipe(Zr(this._drawers.changes)).subscribe(()=>this._setContainerClass(t.opened))}_watchDrawerPosition(t){t.onPositionChanged.pipe(Zr(this._drawers.changes)).subscribe(()=>{Cr({read:()=>this._validateDrawers()},{injector:this._injector})})}_watchDrawerMode(t){t._modeChanged.pipe(Zr(EC(this._drawers.changes,this._destroyed))).subscribe(()=>{this.updateContentMargins(),this._changeDetectorRef.markForCheck()})}_setContainerClass(t){let e=this._element.nativeElement.classList,n=`mat-drawer-container-has-open`;t?e.add(n):e.remove(n)}_validateDrawers(){this._start=this._end=null,this._drawers.forEach(t=>{t.position==`end`?(this._end,this._end=t):(this._start,this._start=t)}),this._right=this._left=null,this._dir&&this._dir.value===`rtl`?(this._left=this._end,this._right=this._start):(this._left=this._start,this._right=this._end)}_isPushed(){return this._isDrawerOpen(this._start)&&this._start.mode!=`over`||this._isDrawerOpen(this._end)&&this._end.mode!=`over`}_onBackdropClicked(){this.backdropClick.emit(),this._closeModalDrawersViaBackdrop()}_closeModalDrawersViaBackdrop(){[this._start,this._end].filter(t=>t&&!t.disableClose&&this._drawerHasBackdrop(t)).forEach(t=>t._closeViaBackdropClick())}_isShowingBackdrop(){return this._isDrawerOpen(this._start)&&this._drawerHasBackdrop(this._start)||this._isDrawerOpen(this._end)&&this._drawerHasBackdrop(this._end)}_isDrawerOpen(t){return t!=null&&t.opened}_drawerHasBackdrop(t){return this._backdropOverride==null?!!t&&t.mode!==`side`:this._backdropOverride}static ɵfac=function(e){return new(e||i)};static ɵcmp=(function(){let t=[[[`mat-drawer`],[`mat-sidenav`]],[[`mat-drawer-content`],[`mat-sidenav-content`]],`*`],e=[`mat-drawer, mat-sidenav`,`mat-drawer-content, mat-sidenav-content`,`*`];function n(c,p){if(c&1){let m=NM();gc(0,`div`,1),Oc(`click`,function(){Tm(m);let v=AM();return Mm(v._onBackdropClicked())}),bh()}if(c&2){let m=AM();Ki(`mat-drawer-shown`,m._isShowingBackdrop())}}function r(c,p){c&1&&(gc(0,`mat-drawer-content`),Pc(1,2),bh())}return Bt({type:i,selectors:[[`mat-drawer-container`]],contentQueries:function(p,m,f){if(p&1&&Lc(f,_t,5)(f,Wt,5),p&2){let v;Fc(v=jc())&&(m._content=v.first),Fc(v=jc())&&(m._allDrawers=v)}},viewQuery:function(p,m){if(p&1&&Mh(_t,5),p&2){let f;Fc(f=jc())&&(m._userContent=f.first)}},hostAttrs:[1,`mat-drawer-container`],hostVars:2,hostBindings:function(p,m){p&2&&Ki(`mat-drawer-container-explicit-backdrop`,m._backdropOverride)},inputs:{autosize:`autosize`,hasBackdrop:`hasBackdrop`},outputs:{backdropClick:`backdropClick`},exportAs:[`matDrawerContainer`],features:[xh([{provide:Jt,useExisting:i}])],ngContentSelectors:e,decls:4,vars:2,consts:[[1,`mat-drawer-backdrop`,3,`mat-drawer-shown`],[1,`mat-drawer-backdrop`,3,`click`]],template:function(p,m){p&1&&(kc(t),vM(0,n,1,2,`div`,0),Pc(1),Pc(2,1),vM(3,r,2,0,`mat-drawer-content`)),p&2&&(EM(m.hasBackdrop?0:-1),Wv(3),EM(m._content?-1:3))},dependencies:[_t],styles:[`.mat-drawer-container {
  position: relative;
  z-index: 1;
  color: var(--%NS%mat-sidenav-content-text-color, var(--%NS%mat-sys-on-background));
  background-color: var(--%NS%mat-sidenav-content-background-color, var(--%NS%mat-sys-background));
  box-sizing: border-box;
  display: block;
  overflow: hidden;
}
.mat-drawer-container[fullscreen] {
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  position: absolute;
}
.mat-drawer-container[fullscreen].mat-drawer-container-has-open {
  overflow: hidden;
}
.mat-drawer-container.mat-drawer-container-explicit-backdrop .mat-drawer-side {
  z-index: 3;
}
.mat-drawer-container.ng-animate-disabled .mat-drawer-backdrop,
.mat-drawer-container.ng-animate-disabled .mat-drawer-content, .ng-animate-disabled .mat-drawer-container .mat-drawer-backdrop,
.ng-animate-disabled .mat-drawer-container .mat-drawer-content {
  transition: none;
}

.mat-drawer-backdrop {
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  position: absolute;
  display: block;
  z-index: 3;
  visibility: hidden;
}
.mat-drawer-backdrop.mat-drawer-shown {
  visibility: visible;
  background-color: var(--%NS%mat-sidenav-scrim-color, color-mix(in srgb, var(--%NS%mat-sys-neutral-variant20) 40%, transparent));
}
.mat-drawer-transition .mat-drawer-backdrop {
  transition-duration: 400ms;
  transition-timing-function: cubic-bezier(0.25, 0.8, 0.25, 1);
  transition-property: background-color, visibility;
}
@media (forced-colors: active) {
  .mat-drawer-backdrop {
    opacity: 0.5;
  }
}

.mat-drawer-content {
  position: relative;
  z-index: 1;
  display: block;
  height: 100%;
  overflow: auto;
}
.mat-drawer-content.mat-drawer-content-hidden {
  opacity: 0;
}
.mat-drawer-transition .mat-drawer-content {
  transition-duration: 400ms;
  transition-timing-function: cubic-bezier(0.25, 0.8, 0.25, 1);
  transition-property: transform, margin-left, margin-right;
}

.mat-drawer {
  position: relative;
  z-index: 4;
  color: var(--%NS%mat-sidenav-container-text-color, var(--%NS%mat-sys-on-surface-variant));
  box-shadow: var(--%NS%mat-sidenav-container-elevation-shadow, none);
  background-color: var(--%NS%mat-sidenav-container-background-color, var(--%NS%mat-sys-surface));
  border-top-right-radius: var(--%NS%mat-sidenav-container-shape, var(--%NS%mat-sys-corner-large));
  border-bottom-right-radius: var(--%NS%mat-sidenav-container-shape, var(--%NS%mat-sys-corner-large));
  width: var(--%NS%mat-sidenav-container-width, 360px);
  display: block;
  position: absolute;
  top: 0;
  bottom: 0;
  z-index: 3;
  outline: 0;
  box-sizing: border-box;
  overflow-y: auto;
  transform: translate3d(-100%, 0, 0);
}
@media (forced-colors: active) {
  .mat-drawer, [dir=rtl] .mat-drawer.mat-drawer-end {
    border-right: solid 1px currentColor;
  }
}
@media (forced-colors: active) {
  [dir=rtl] .mat-drawer, .mat-drawer.mat-drawer-end {
    border-left: solid 1px currentColor;
    border-right: none;
  }
}
.mat-drawer.mat-drawer-side {
  z-index: 2;
}
.mat-drawer.mat-drawer-end {
  right: 0;
  transform: translate3d(100%, 0, 0);
  border-top-left-radius: var(--%NS%mat-sidenav-container-shape, var(--%NS%mat-sys-corner-large));
  border-bottom-left-radius: var(--%NS%mat-sidenav-container-shape, var(--%NS%mat-sys-corner-large));
  border-top-right-radius: 0;
  border-bottom-right-radius: 0;
}
[dir=rtl] .mat-drawer {
  border-top-left-radius: var(--%NS%mat-sidenav-container-shape, var(--%NS%mat-sys-corner-large));
  border-bottom-left-radius: var(--%NS%mat-sidenav-container-shape, var(--%NS%mat-sys-corner-large));
  border-top-right-radius: 0;
  border-bottom-right-radius: 0;
  transform: translate3d(100%, 0, 0);
}
[dir=rtl] .mat-drawer.mat-drawer-end {
  border-top-right-radius: var(--%NS%mat-sidenav-container-shape, var(--%NS%mat-sys-corner-large));
  border-bottom-right-radius: var(--%NS%mat-sidenav-container-shape, var(--%NS%mat-sys-corner-large));
  border-top-left-radius: 0;
  border-bottom-left-radius: 0;
  left: 0;
  right: auto;
  transform: translate3d(-100%, 0, 0);
}
.mat-drawer-transition .mat-drawer {
  transition: transform 400ms cubic-bezier(0.25, 0.8, 0.25, 1);
}
.mat-drawer:not(.mat-drawer-opened):not(.mat-drawer-animating) {
  visibility: hidden;
  box-shadow: none;
}
.mat-drawer:not(.mat-drawer-opened):not(.mat-drawer-animating) .mat-drawer-inner-container {
  display: none;
}
.mat-drawer.mat-drawer-opened.mat-drawer-opened {
  transform: none;
}

.mat-drawer-side {
  box-shadow: none;
  border-right-color: var(--%NS%mat-sidenav-container-divider-color, transparent);
  border-right-width: 1px;
  border-right-style: solid;
}
.mat-drawer-side.mat-drawer-end {
  border-left-color: var(--%NS%mat-sidenav-container-divider-color, transparent);
  border-left-width: 1px;
  border-left-style: solid;
  border-right: none;
}
[dir=rtl] .mat-drawer-side {
  border-left-color: var(--%NS%mat-sidenav-container-divider-color, transparent);
  border-left-width: 1px;
  border-left-style: solid;
  border-right: none;
}
[dir=rtl] .mat-drawer-side.mat-drawer-end {
  border-right-color: var(--%NS%mat-sidenav-container-divider-color, transparent);
  border-right-width: 1px;
  border-right-style: solid;
  border-left: none;
}

.mat-drawer-inner-container {
  width: 100%;
  height: 100%;
  overflow: auto;
}

.mat-sidenav-fixed {
  position: fixed;
}
`],encapsulation:2})})()}return i})();var St=(()=>{class i extends _t{static ɵfac=(()=>{let t;return function(n){return(t||(t=zi(i)))(n||i)}})();static ɵcmp=(function(){return Bt({type:i,selectors:[[`mat-sidenav-content`]],hostAttrs:[1,`mat-drawer-content`,`mat-sidenav-content`],features:[xh([{provide:V4,useExisting:i},{provide:_t,useExisting:i}]),Zi],ngContentSelectors:[`*`],decls:1,vars:0,template:function(n,r){n&1&&(kc(),Pc(0))},encapsulation:2})})()}return i})();var ti=(()=>{class i extends Wt{get fixedInViewport(){return this._fixedInViewport}set fixedInViewport(t){this._fixedInViewport=Wi(t)}_fixedInViewport=!1;get fixedTopGap(){return this._fixedTopGap}set fixedTopGap(t){this._fixedTopGap=V0(t)}_fixedTopGap=0;get fixedBottomGap(){return this._fixedBottomGap}set fixedBottomGap(t){this._fixedBottomGap=V0(t)}_fixedBottomGap=0;static ɵfac=(()=>{let t;return function(n){return(t||(t=zi(i)))(n||i)}})();static ɵcmp=(function(){return Bt({type:i,selectors:[[`mat-sidenav`]],hostAttrs:[1,`mat-drawer`,`mat-sidenav`],hostVars:16,hostBindings:function(n,r){n&2&&(Sr(`tabIndex`,r.mode!==`side`?`-1`:null)(`align`,null),Rh(`top`,r.fixedInViewport?r.fixedTopGap:null,`px`)(`bottom`,r.fixedInViewport?r.fixedBottomGap:null,`px`),Ki(`mat-drawer-end`,r.position===`end`)(`mat-drawer-over`,r.mode===`over`)(`mat-drawer-push`,r.mode===`push`)(`mat-drawer-side`,r.mode===`side`)(`mat-sidenav-fixed`,r.fixedInViewport))},inputs:{fixedInViewport:`fixedInViewport`,fixedTopGap:`fixedTopGap`,fixedBottomGap:`fixedBottomGap`},exportAs:[`matSidenav`],features:[xh([{provide:Wt,useExisting:i}]),Zi],ngContentSelectors:[`*`],decls:3,vars:0,consts:[[`content`,``],[`cdkScrollable`,``,1,`mat-drawer-inner-container`]],template:function(n,r){n&1&&(kc(),gc(0,`div`,1,0),Pc(2),bh())},dependencies:[V4],encapsulation:2})})()}return i})();var te=(()=>{class i extends Zt{_allDrawers=void 0;_content=void 0;static ɵfac=(()=>{let t;return function(n){return(t||(t=zi(i)))(n||i)}})();static ɵcmp=(function(){let t=[[[`mat-drawer`],[`mat-sidenav`]],[[`mat-drawer-content`],[`mat-sidenav-content`]],`*`],e=[`mat-drawer, mat-sidenav`,`mat-drawer-content, mat-sidenav-content`,`*`];function n(c,p){if(c&1){let m=NM();gc(0,`div`,1),Oc(`click`,function(){Tm(m);let v=AM();return Mm(v._onBackdropClicked())}),bh()}if(c&2){let m=AM();Ki(`mat-drawer-shown`,m._isShowingBackdrop())}}function r(c,p){c&1&&(gc(0,`mat-sidenav-content`),Pc(1,2),bh())}return Bt({type:i,selectors:[[`mat-sidenav-container`]],contentQueries:function(p,m,f){if(p&1&&Lc(f,St,5)(f,ti,5),p&2){let v;Fc(v=jc())&&(m._content=v.first),Fc(v=jc())&&(m._allDrawers=v)}},hostAttrs:[1,`mat-drawer-container`,`mat-sidenav-container`],hostVars:2,hostBindings:function(p,m){p&2&&Ki(`mat-drawer-container-explicit-backdrop`,m._backdropOverride)},exportAs:[`matSidenavContainer`],features:[xh([{provide:Jt,useExisting:i},{provide:Zt,useExisting:i}]),Zi],ngContentSelectors:e,decls:4,vars:2,consts:[[1,`mat-drawer-backdrop`,3,`mat-drawer-shown`],[1,`mat-drawer-backdrop`,3,`click`]],template:function(p,m){p&1&&(kc(t),vM(0,n,1,2,`div`,0),Pc(1),Pc(2,1),vM(3,r,2,0,`mat-sidenav-content`)),p&2&&(EM(m.hasBackdrop?0:-1),Wv(3),EM(m._content?-1:3))},dependencies:[St],styles:[`.mat-drawer-container {
  position: relative;
  z-index: 1;
  color: var(--%NS%mat-sidenav-content-text-color, var(--%NS%mat-sys-on-background));
  background-color: var(--%NS%mat-sidenav-content-background-color, var(--%NS%mat-sys-background));
  box-sizing: border-box;
  display: block;
  overflow: hidden;
}
.mat-drawer-container[fullscreen] {
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  position: absolute;
}
.mat-drawer-container[fullscreen].mat-drawer-container-has-open {
  overflow: hidden;
}
.mat-drawer-container.mat-drawer-container-explicit-backdrop .mat-drawer-side {
  z-index: 3;
}
.mat-drawer-container.ng-animate-disabled .mat-drawer-backdrop,
.mat-drawer-container.ng-animate-disabled .mat-drawer-content, .ng-animate-disabled .mat-drawer-container .mat-drawer-backdrop,
.ng-animate-disabled .mat-drawer-container .mat-drawer-content {
  transition: none;
}

.mat-drawer-backdrop {
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  position: absolute;
  display: block;
  z-index: 3;
  visibility: hidden;
}
.mat-drawer-backdrop.mat-drawer-shown {
  visibility: visible;
  background-color: var(--%NS%mat-sidenav-scrim-color, color-mix(in srgb, var(--%NS%mat-sys-neutral-variant20) 40%, transparent));
}
.mat-drawer-transition .mat-drawer-backdrop {
  transition-duration: 400ms;
  transition-timing-function: cubic-bezier(0.25, 0.8, 0.25, 1);
  transition-property: background-color, visibility;
}
@media (forced-colors: active) {
  .mat-drawer-backdrop {
    opacity: 0.5;
  }
}

.mat-drawer-content {
  position: relative;
  z-index: 1;
  display: block;
  height: 100%;
  overflow: auto;
}
.mat-drawer-content.mat-drawer-content-hidden {
  opacity: 0;
}
.mat-drawer-transition .mat-drawer-content {
  transition-duration: 400ms;
  transition-timing-function: cubic-bezier(0.25, 0.8, 0.25, 1);
  transition-property: transform, margin-left, margin-right;
}

.mat-drawer {
  position: relative;
  z-index: 4;
  color: var(--%NS%mat-sidenav-container-text-color, var(--%NS%mat-sys-on-surface-variant));
  box-shadow: var(--%NS%mat-sidenav-container-elevation-shadow, none);
  background-color: var(--%NS%mat-sidenav-container-background-color, var(--%NS%mat-sys-surface));
  border-top-right-radius: var(--%NS%mat-sidenav-container-shape, var(--%NS%mat-sys-corner-large));
  border-bottom-right-radius: var(--%NS%mat-sidenav-container-shape, var(--%NS%mat-sys-corner-large));
  width: var(--%NS%mat-sidenav-container-width, 360px);
  display: block;
  position: absolute;
  top: 0;
  bottom: 0;
  z-index: 3;
  outline: 0;
  box-sizing: border-box;
  overflow-y: auto;
  transform: translate3d(-100%, 0, 0);
}
@media (forced-colors: active) {
  .mat-drawer, [dir=rtl] .mat-drawer.mat-drawer-end {
    border-right: solid 1px currentColor;
  }
}
@media (forced-colors: active) {
  [dir=rtl] .mat-drawer, .mat-drawer.mat-drawer-end {
    border-left: solid 1px currentColor;
    border-right: none;
  }
}
.mat-drawer.mat-drawer-side {
  z-index: 2;
}
.mat-drawer.mat-drawer-end {
  right: 0;
  transform: translate3d(100%, 0, 0);
  border-top-left-radius: var(--%NS%mat-sidenav-container-shape, var(--%NS%mat-sys-corner-large));
  border-bottom-left-radius: var(--%NS%mat-sidenav-container-shape, var(--%NS%mat-sys-corner-large));
  border-top-right-radius: 0;
  border-bottom-right-radius: 0;
}
[dir=rtl] .mat-drawer {
  border-top-left-radius: var(--%NS%mat-sidenav-container-shape, var(--%NS%mat-sys-corner-large));
  border-bottom-left-radius: var(--%NS%mat-sidenav-container-shape, var(--%NS%mat-sys-corner-large));
  border-top-right-radius: 0;
  border-bottom-right-radius: 0;
  transform: translate3d(100%, 0, 0);
}
[dir=rtl] .mat-drawer.mat-drawer-end {
  border-top-right-radius: var(--%NS%mat-sidenav-container-shape, var(--%NS%mat-sys-corner-large));
  border-bottom-right-radius: var(--%NS%mat-sidenav-container-shape, var(--%NS%mat-sys-corner-large));
  border-top-left-radius: 0;
  border-bottom-left-radius: 0;
  left: 0;
  right: auto;
  transform: translate3d(-100%, 0, 0);
}
.mat-drawer-transition .mat-drawer {
  transition: transform 400ms cubic-bezier(0.25, 0.8, 0.25, 1);
}
.mat-drawer:not(.mat-drawer-opened):not(.mat-drawer-animating) {
  visibility: hidden;
  box-shadow: none;
}
.mat-drawer:not(.mat-drawer-opened):not(.mat-drawer-animating) .mat-drawer-inner-container {
  display: none;
}
.mat-drawer.mat-drawer-opened.mat-drawer-opened {
  transform: none;
}

.mat-drawer-side {
  box-shadow: none;
  border-right-color: var(--%NS%mat-sidenav-container-divider-color, transparent);
  border-right-width: 1px;
  border-right-style: solid;
}
.mat-drawer-side.mat-drawer-end {
  border-left-color: var(--%NS%mat-sidenav-container-divider-color, transparent);
  border-left-width: 1px;
  border-left-style: solid;
  border-right: none;
}
[dir=rtl] .mat-drawer-side {
  border-left-color: var(--%NS%mat-sidenav-container-divider-color, transparent);
  border-left-width: 1px;
  border-left-style: solid;
  border-right: none;
}
[dir=rtl] .mat-drawer-side.mat-drawer-end {
  border-right-color: var(--%NS%mat-sidenav-container-divider-color, transparent);
  border-right-width: 1px;
  border-right-style: solid;
  border-left: none;
}

.mat-drawer-inner-container {
  width: 100%;
  height: 100%;
  overflow: auto;
}

.mat-sidenav-fixed {
  position: fixed;
}
`],encapsulation:2})})()}return i})();function ie(i,a){let t,e=i;for(;e;){let n=e.data?.[a];n!==void 0&&(t=n),e=e.firstChild}return t}var _e=new E(`MAT_PROGRESS_BAR_DEFAULT_OPTIONS`);var ne=(()=>{class i{_elementRef=p(se$1);_ngZone=p(K);_changeDetectorRef=p(Tr);_renderer=p(lt);_cleanupTransitionEnd;constructor(){let t=ya(),e=p(_e,{optional:!0});this._isNoopAnimation=t===`di-disabled`,t===`reduced-motion`&&this._elementRef.nativeElement.classList.add(`mat-progress-bar-reduced-motion`),e&&(e.color&&(this.color=this._defaultColor=e.color),this.mode=e.mode||this.mode)}_isNoopAnimation;get color(){return this._color||this._defaultColor}set color(t){this._color=t}_color;_defaultColor=`primary`;get value(){return this._value}set value(t){this._value=ee(t||0),this._changeDetectorRef.markForCheck()}_value=0;get bufferValue(){return this._bufferValue||0}set bufferValue(t){this._bufferValue=ee(t||0),this._changeDetectorRef.markForCheck()}_bufferValue=0;animationEnd=new te$1;get mode(){return this._mode}set mode(t){this._mode=t,this._changeDetectorRef.markForCheck()}_mode=`determinate`;ngAfterViewInit(){this._ngZone.runOutsideAngular(()=>{this._cleanupTransitionEnd=this._renderer.listen(this._elementRef.nativeElement,`transitionend`,this._transitionendHandler)})}ngOnDestroy(){this._cleanupTransitionEnd?.()}_getPrimaryBarTransform(){return`scaleX(${this._isIndeterminate()?1:this.value/100})`}_getBufferBarFlexBasis(){return`${this.mode===`buffer`?this.bufferValue:100}%`}_isIndeterminate(){return this.mode===`indeterminate`||this.mode===`query`}_transitionendHandler=t=>{this.animationEnd.observers.length===0||!t.target||!t.target.classList.contains(`mdc-linear-progress__primary-bar`)||(this.mode===`determinate`||this.mode===`buffer`)&&this._ngZone.run(()=>this.animationEnd.next({value:this.value}))};static ɵfac=function(e){return new(e||i)};static ɵcmp=(function(){function t(e,n){e&1&&Ih(0,`div`,2)}return Bt({type:i,selectors:[[`mat-progress-bar`]],hostAttrs:[`role`,`progressbar`,`aria-valuemin`,`0`,`aria-valuemax`,`100`,`tabindex`,`-1`,1,`mat-mdc-progress-bar`,`mdc-linear-progress`],hostVars:10,hostBindings:function(n,r){n&2&&(Sr(`aria-valuenow`,r._isIndeterminate()?null:r.value)(`mode`,r.mode),Nh(`mat-`+r.color),Ki(`_mat-animation-noopable`,r._isNoopAnimation)(`mdc-linear-progress--animation-ready`,!r._isNoopAnimation)(`mdc-linear-progress--indeterminate`,r._isIndeterminate()))},inputs:{color:`color`,value:[2,`value`,`value`,KR],bufferValue:[2,`bufferValue`,`bufferValue`,KR],mode:`mode`},outputs:{animationEnd:`animationEnd`},exportAs:[`matProgressBar`],decls:7,vars:5,consts:[[`aria-hidden`,`true`,1,`mdc-linear-progress__buffer`],[1,`mdc-linear-progress__buffer-bar`],[1,`mdc-linear-progress__buffer-dots`],[`aria-hidden`,`true`,1,`mdc-linear-progress__bar`,`mdc-linear-progress__primary-bar`],[1,`mdc-linear-progress__bar-inner`],[`aria-hidden`,`true`,1,`mdc-linear-progress__bar`,`mdc-linear-progress__secondary-bar`]],template:function(n,r){n&1&&(Ac(0,`div`,0),Ih(1,`div`,1),vM(2,t,1,0,`div`,2),xc(),Ac(3,`div`,3),Ih(4,`span`,4),xc(),Ac(5,`div`,5),Ih(6,`span`,4),xc()),n&2&&(Wv(),Rh(`flex-basis`,r._getBufferBarFlexBasis()),Wv(),EM(r.mode===`buffer`?2:-1),Wv(),Rh(`transform`,r._getPrimaryBarTransform()))},styles:[`.mat-mdc-progress-bar {
  --%NS%mat-progress-bar-animation-multiplier: 1;
  display: block;
  text-align: start;
}
.mat-mdc-progress-bar[mode=query] {
  transform: scaleX(-1);
}
.mat-mdc-progress-bar._mat-animation-noopable .mdc-linear-progress__buffer-dots,
.mat-mdc-progress-bar._mat-animation-noopable .mdc-linear-progress__primary-bar,
.mat-mdc-progress-bar._mat-animation-noopable .mdc-linear-progress__secondary-bar,
.mat-mdc-progress-bar._mat-animation-noopable .mdc-linear-progress__bar-inner.mdc-linear-progress__bar-inner {
  animation: none;
}
.mat-mdc-progress-bar._mat-animation-noopable .mdc-linear-progress__primary-bar,
.mat-mdc-progress-bar._mat-animation-noopable .mdc-linear-progress__buffer-bar {
  transition: transform 1ms;
}

.mat-progress-bar-reduced-motion {
  --%NS%mat-progress-bar-animation-multiplier: 2;
}

.mdc-linear-progress {
  position: relative;
  width: 100%;
  transform: translateZ(0);
  outline: 1px solid transparent;
  overflow-x: hidden;
  transition: opacity 250ms 0ms cubic-bezier(0.4, 0, 0.6, 1);
  height: max(var(--%NS%mat-progress-bar-track-height, 4px), var(--%NS%mat-progress-bar-active-indicator-height, 4px));
}
@media (forced-colors: active) {
  .mdc-linear-progress {
    outline-color: CanvasText;
  }
}

.mdc-linear-progress__bar {
  position: absolute;
  top: 0;
  bottom: 0;
  margin: auto 0;
  width: 100%;
  animation: none;
  transform-origin: top left;
  transition: transform 250ms 0ms cubic-bezier(0.4, 0, 0.6, 1);
  height: var(--%NS%mat-progress-bar-active-indicator-height, 4px);
}
.mdc-linear-progress--indeterminate .mdc-linear-progress__bar {
  transition: none;
}
[dir=rtl] .mdc-linear-progress__bar {
  right: 0;
  transform-origin: center right;
}

.mdc-linear-progress__bar-inner {
  display: inline-block;
  position: absolute;
  width: 100%;
  animation: none;
  border-top-style: solid;
  border-color: var(--%NS%mat-progress-bar-active-indicator-color, var(--%NS%mat-sys-primary));
  border-top-width: var(--%NS%mat-progress-bar-active-indicator-height, 4px);
}

.mdc-linear-progress__buffer {
  display: flex;
  position: absolute;
  top: 0;
  bottom: 0;
  margin: auto 0;
  width: 100%;
  overflow: hidden;
  height: var(--%NS%mat-progress-bar-track-height, 4px);
  border-radius: var(--%NS%mat-progress-bar-track-shape, var(--%NS%mat-sys-corner-none));
}

.mdc-linear-progress__buffer-dots {
  background-image: radial-gradient(circle, var(--%NS%mat-progress-bar-track-color, var(--%NS%mat-sys-surface-variant)) calc(var(--%NS%mat-progress-bar-track-height, 4px) / 2), transparent 0);
  background-repeat: repeat-x;
  background-size: calc(calc(var(--%NS%mat-progress-bar-track-height, 4px) / 2) * 5);
  background-position: left;
  flex: auto;
  transform: rotate(180deg);
  animation: mdc-linear-progress-buffering calc(250ms * var(--%NS%mat-progress-bar-animation-multiplier)) infinite linear;
}
@media (forced-colors: active) {
  .mdc-linear-progress__buffer-dots {
    background-color: ButtonBorder;
  }
}
[dir=rtl] .mdc-linear-progress__buffer-dots {
  animation: mdc-linear-progress-buffering-reverse calc(250ms * var(--%NS%mat-progress-bar-animation-multiplier)) infinite linear;
  transform: rotate(0);
}

.mdc-linear-progress__buffer-bar {
  flex: 0 1 100%;
  transition: flex-basis 250ms 0ms cubic-bezier(0.4, 0, 0.6, 1);
  background-color: var(--%NS%mat-progress-bar-track-color, var(--%NS%mat-sys-surface-variant));
}

.mdc-linear-progress__primary-bar {
  transform: scaleX(0);
}
.mdc-linear-progress--indeterminate .mdc-linear-progress__primary-bar {
  left: -145.166611%;
}
.mdc-linear-progress--indeterminate.mdc-linear-progress--animation-ready .mdc-linear-progress__primary-bar {
  animation: mdc-linear-progress-primary-indeterminate-translate calc(2s * var(--%NS%mat-progress-bar-animation-multiplier)) infinite linear;
}
.mdc-linear-progress--indeterminate.mdc-linear-progress--animation-ready .mdc-linear-progress__primary-bar > .mdc-linear-progress__bar-inner {
  animation: mdc-linear-progress-primary-indeterminate-scale calc(2s * var(--%NS%mat-progress-bar-animation-multiplier)) infinite linear;
}
[dir=rtl] .mdc-linear-progress.mdc-linear-progress--animation-ready .mdc-linear-progress__primary-bar {
  animation-name: mdc-linear-progress-primary-indeterminate-translate-reverse;
}
[dir=rtl] .mdc-linear-progress.mdc-linear-progress--indeterminate .mdc-linear-progress__primary-bar {
  right: -145.166611%;
  left: auto;
}

.mdc-linear-progress__secondary-bar {
  display: none;
}
.mdc-linear-progress--indeterminate .mdc-linear-progress__secondary-bar {
  left: -54.888891%;
  display: block;
}
.mdc-linear-progress--indeterminate.mdc-linear-progress--animation-ready .mdc-linear-progress__secondary-bar {
  animation: mdc-linear-progress-secondary-indeterminate-translate calc(2s * var(--%NS%mat-progress-bar-animation-multiplier)) infinite linear;
}
.mdc-linear-progress--indeterminate.mdc-linear-progress--animation-ready .mdc-linear-progress__secondary-bar > .mdc-linear-progress__bar-inner {
  animation: mdc-linear-progress-secondary-indeterminate-scale calc(2s * var(--%NS%mat-progress-bar-animation-multiplier)) infinite linear;
}
[dir=rtl] .mdc-linear-progress.mdc-linear-progress--animation-ready .mdc-linear-progress__secondary-bar {
  animation-name: mdc-linear-progress-secondary-indeterminate-translate-reverse;
}
[dir=rtl] .mdc-linear-progress.mdc-linear-progress--indeterminate .mdc-linear-progress__secondary-bar {
  right: -54.888891%;
  left: auto;
}

@keyframes mdc-linear-progress-buffering {
  from {
    transform: rotate(180deg) translateX(calc(var(--%NS%mat-progress-bar-track-height, 4px) * -2.5));
  }
}
@keyframes mdc-linear-progress-primary-indeterminate-translate {
  0% {
    transform: translateX(0);
  }
  20% {
    animation-timing-function: cubic-bezier(0.5, 0, 0.701732, 0.495819);
    transform: translateX(0);
  }
  59.15% {
    animation-timing-function: cubic-bezier(0.302435, 0.381352, 0.55, 0.956352);
    transform: translateX(83.67142%);
  }
  100% {
    transform: translateX(200.611057%);
  }
}
@keyframes mdc-linear-progress-primary-indeterminate-scale {
  0% {
    transform: scaleX(0.08);
  }
  36.65% {
    animation-timing-function: cubic-bezier(0.334731, 0.12482, 0.785844, 1);
    transform: scaleX(0.08);
  }
  69.15% {
    animation-timing-function: cubic-bezier(0.06, 0.11, 0.6, 1);
    transform: scaleX(0.661479);
  }
  100% {
    transform: scaleX(0.08);
  }
}
@keyframes mdc-linear-progress-secondary-indeterminate-translate {
  0% {
    animation-timing-function: cubic-bezier(0.15, 0, 0.515058, 0.409685);
    transform: translateX(0);
  }
  25% {
    animation-timing-function: cubic-bezier(0.31033, 0.284058, 0.8, 0.733712);
    transform: translateX(37.651913%);
  }
  48.35% {
    animation-timing-function: cubic-bezier(0.4, 0.627035, 0.6, 0.902026);
    transform: translateX(84.386165%);
  }
  100% {
    transform: translateX(160.277782%);
  }
}
@keyframes mdc-linear-progress-secondary-indeterminate-scale {
  0% {
    animation-timing-function: cubic-bezier(0.205028, 0.057051, 0.57661, 0.453971);
    transform: scaleX(0.08);
  }
  19.15% {
    animation-timing-function: cubic-bezier(0.152313, 0.196432, 0.648374, 1.004315);
    transform: scaleX(0.457104);
  }
  44.15% {
    animation-timing-function: cubic-bezier(0.257759, -0.003163, 0.211762, 1.38179);
    transform: scaleX(0.72796);
  }
  100% {
    transform: scaleX(0.08);
  }
}
@keyframes mdc-linear-progress-primary-indeterminate-translate-reverse {
  0% {
    transform: translateX(0);
  }
  20% {
    animation-timing-function: cubic-bezier(0.5, 0, 0.701732, 0.495819);
    transform: translateX(0);
  }
  59.15% {
    animation-timing-function: cubic-bezier(0.302435, 0.381352, 0.55, 0.956352);
    transform: translateX(-83.67142%);
  }
  100% {
    transform: translateX(-200.611057%);
  }
}
@keyframes mdc-linear-progress-secondary-indeterminate-translate-reverse {
  0% {
    animation-timing-function: cubic-bezier(0.15, 0, 0.515058, 0.409685);
    transform: translateX(0);
  }
  25% {
    animation-timing-function: cubic-bezier(0.31033, 0.284058, 0.8, 0.733712);
    transform: translateX(-37.651913%);
  }
  48.35% {
    animation-timing-function: cubic-bezier(0.4, 0.627035, 0.6, 0.902026);
    transform: translateX(-84.386165%);
  }
  100% {
    transform: translateX(-160.277782%);
  }
}
@keyframes mdc-linear-progress-buffering-reverse {
  from {
    transform: translateX(-10px);
  }
}
`],encapsulation:2})})()}return i})();function ee(i,a=0,t=100){return Math.max(a,Math.min(t,i))}var ue=[`*`];function fe(i,a){i&1&&Nc(0,`mat-progress-bar`,0)}function ve(i,a){if(i&1&&(gc(0,`mlt-pagina`),Nc(1,`mlt-mensajes`,1),bh()),i&2){let t=AM();Wv(),zD(`mensajes`,t.errores())}}function we(i,a){i&1&&Pc(0)}var Nt=class i{cargando=ns(!1,{transform:Oe$1});errores=ns([]);static ɵfac=function(t){return new(t||i)};static ɵcmp=Bt({type:i,selectors:[[`mlt-cargando`]],inputs:{cargando:[1,`cargando`],errores:[1,`errores`]},ngContentSelectors:ue,decls:3,vars:1,consts:[[`mode`,`indeterminate`],[3,`mensajes`]],template:function(t,e){t&1&&(kc(),vM(0,fe,1,0,`mat-progress-bar`,0)(1,ve,2,1,`mlt-pagina`)(2,we,1,0)),t&2&&EM(e.cargando()?0:e.errores().length?1:2)},dependencies:[ne,Zn,s],styles:[`[_nghost-%COMP%]{display:contents}`]})};var xe=[`*`];var ye=`No se han podido cargar los datos.`;function ke(i){return i instanceof Error&&i.message||typeof i==`object`&&i!==null&&`message`in i&&typeof i.message==`string`&&i.message?i.message:typeof i==`string`&&i?i:ye}var Ct=class i{recurso=ns.required();tuvoValor=ln({source:()=>({recurso:this.recurso(),hay:this.recurso().hasValue()}),computation:({recurso:a,hay:t},e)=>t||e?.source.recurso===a&&e.value});cargando=ze$1(()=>this.recurso().isLoading()&&!this.tuvoValor());errores=ze$1(()=>{let a=this.tuvoValor()?void 0:this.recurso().error();return a?[ke(a)]:[]});static ɵfac=function(t){return new(t||i)};static ɵcmp=Bt({type:i,selectors:[[`mlt-recurso`]],inputs:{recurso:[1,`recurso`]},ngContentSelectors:xe,decls:2,vars:2,consts:[[3,`cargando`,`errores`]],template:function(t,e){t&1&&(kc(),gc(0,`mlt-cargando`,0),Pc(1),bh()),t&2&&zD(`cargando`,e.cargando())(`errores`,e.errores())},dependencies:[Nt],encapsulation:2})};var Se=(()=>{class i{static ɵfac=function(e){return new(e||i)};static ɵdir=xe$1({type:i,selectors:[[`mat-toolbar-row`]],hostAttrs:[1,`mat-toolbar-row`],exportAs:[`matToolbarRow`]})}return i})();var ae=(()=>{class i{_elementRef=p(se$1);_platform=p(Lr);_document=p(j);color;_toolbarRows;ngAfterViewInit(){this._platform.isBrowser&&(this._checkToolbarMixedModes(),this._toolbarRows.changes.subscribe(()=>this._checkToolbarMixedModes()))}_checkToolbarMixedModes(){this._toolbarRows.length}static ɵfac=function(e){return new(e||i)};static ɵcmp=(function(){let t=[`*`,[[`mat-toolbar-row`]]];return Bt({type:i,selectors:[[`mat-toolbar`]],contentQueries:function(r,c,p){if(r&1&&Lc(p,Se,5),r&2){let m;Fc(m=jc())&&(c._toolbarRows=m)}},hostAttrs:[1,`mat-toolbar`],hostVars:6,hostBindings:function(r,c){r&2&&(Nh(c.color?`mat-`+c.color:``),Ki(`mat-toolbar-multiple-rows`,c._toolbarRows.length>0)(`mat-toolbar-single-row`,c._toolbarRows.length===0))},inputs:{color:`color`},exportAs:[`matToolbar`],ngContentSelectors:[`*`,`mat-toolbar-row`],decls:2,vars:0,template:function(r,c){r&1&&(kc(t),Pc(0),Pc(1,1))},styles:[`.mat-toolbar {
  background: var(--%NS%mat-toolbar-container-background-color, var(--%NS%mat-sys-surface));
  color: var(--%NS%mat-toolbar-container-text-color, var(--%NS%mat-sys-on-surface));
}
.mat-toolbar, .mat-toolbar h1, .mat-toolbar h2, .mat-toolbar h3, .mat-toolbar h4, .mat-toolbar h5, .mat-toolbar h6 {
  font-family: var(--%NS%mat-toolbar-title-text-font, var(--%NS%mat-sys-title-large-font));
  font-size: var(--%NS%mat-toolbar-title-text-size, var(--%NS%mat-sys-title-large-size));
  line-height: var(--%NS%mat-toolbar-title-text-line-height, var(--%NS%mat-sys-title-large-line-height));
  font-weight: var(--%NS%mat-toolbar-title-text-weight, var(--%NS%mat-sys-title-large-weight));
  letter-spacing: var(--%NS%mat-toolbar-title-text-tracking, var(--%NS%mat-sys-title-large-tracking));
  margin: 0;
}
@media (forced-colors: active) {
  .mat-toolbar {
    outline: solid 1px;
  }
}
.mat-toolbar .mat-form-field-underline,
.mat-toolbar .mat-form-field-ripple,
.mat-toolbar .mat-focused .mat-form-field-ripple {
  background-color: currentColor;
}
.mat-toolbar .mat-form-field-label,
.mat-toolbar .mat-focused .mat-form-field-label,
.mat-toolbar .mat-select-value,
.mat-toolbar .mat-select-arrow,
.mat-toolbar .mat-form-field.mat-focused .mat-select-arrow {
  color: inherit;
}
.mat-toolbar .mat-input-element {
  caret-color: currentColor;
}
.mat-toolbar .mat-mdc-button-base.mat-mdc-button-base.mat-unthemed {
  --%NS%mat-button-text-label-text-color: var(--%NS%mat-toolbar-container-text-color, var(--%NS%mat-sys-on-surface));
  --%NS%mat-button-outlined-label-text-color: var(--%NS%mat-toolbar-container-text-color, var(--%NS%mat-sys-on-surface));
}

.mat-toolbar-row, .mat-toolbar-single-row {
  display: flex;
  box-sizing: border-box;
  padding: 0 16px;
  width: 100%;
  flex-direction: row;
  align-items: center;
  white-space: nowrap;
  height: var(--%NS%mat-toolbar-standard-height, 64px);
}
@media (max-width: 599px) {
  .mat-toolbar-row, .mat-toolbar-single-row {
    height: var(--%NS%mat-toolbar-mobile-height, 56px);
  }
}

.mat-toolbar-multiple-rows {
  display: flex;
  box-sizing: border-box;
  flex-direction: column;
  width: 100%;
  min-height: var(--%NS%mat-toolbar-standard-height, 64px);
}
@media (max-width: 599px) {
  .mat-toolbar-multiple-rows {
    min-height: var(--%NS%mat-toolbar-mobile-height, 56px);
  }
}
`],encapsulation:2})})()}return i})();function Ne(i,a){if(i&1&&(gc(0,`span`,2),nR(1),bh(),gc(2,`span`,3),nR(3),bh(),gc(4,`span`,4),nR(5),bh()),i&2){let t=a;Wv(),sE(t.meta.proyecto),Wv(2),aE(``,t.meta.modulo,` · v`,t.meta.version),Wv(2),sE(t.meta.estado)}}var Mt=class i{spec=p(pn);menuPulsado=vW();static ɵfac=function(t){return new(t||i)};static ɵcmp=Bt({type:i,selectors:[[`mlt-cabecera`]],outputs:{menuPulsado:`menuPulsado`},decls:5,vars:1,consts:[[1,`c-cabecera`],[`matIconButton`,``,`type`,`button`,`aria-label`,`Abrir el menú`,1,`c-cabecera__menu`,3,`click`],[1,`c-cabecera__titulo`],[1,`c-cabecera__sub`],[1,`c-cabecera__estado`]],template:function(t,e){if(t&1&&(gc(0,`mat-toolbar`,0)(1,`button`,1),Oc(`click`,function(){return e.menuPulsado.emit()}),gc(2,`mat-icon`),nR(3,`menu`),bh()(),vM(4,Ne,6,4),bh()),t&2){let n;Wv(4),EM((n=e.spec.modelo())?4:-1,n)}},dependencies:[ae,Ea,m6],styles:[`.c-cabecera[_ngcontent-%COMP%]{--%NS%cabecera-titulo-font-size: var(--%NS%mlt-sys-font-size-6);--%NS%cabecera-titulo-font-weight: var(--%NS%mlt-sys-font-weight-black);--%NS%cabecera-titulo-color: var(--%NS%mlt-sys-color-blanco-9);--%NS%cabecera-sub-font-size: var(--%NS%mlt-sys-font-size-3);--%NS%cabecera-sub-font-weight: var(--%NS%mlt-sys-font-weight-medium);--%NS%cabecera-sub-color: var(--%NS%mlt-sys-color-pizarra-6);--%NS%cabecera-sub-margen: var(--%NS%mlt-sys-margin-6);--%NS%cabecera-estado-font-size: var(--%NS%mlt-sys-font-size-3);--%NS%cabecera-estado-color: var(--%NS%mlt-sys-color-aviso-6);--%NS%cabecera-estado-separacion: var(--%NS%mlt-sys-margin-3);--%NS%cabecera-punto-tamano: var(--%NS%mlt-sys-width-3);--%NS%cabecera-punto-halo-ancho: var(--%NS%mlt-sys-border-width-grueso);--%NS%cabecera-punto-halo-opacidad: var(--%NS%mlt-sys-opacity-apagado);--%NS%cabecera-boton-icono-color: var(--%NS%mlt-sys-color-blanco-9);--%NS%cabecera-boton-capa-color: var(--%NS%mlt-sys-color-blanco-9);--%NS%cabecera-boton-capa-opacidad: var(--%NS%mlt-sys-opacity-fantasma);--%NS%mat-icon-button-icon-color: var(--%NS%cabecera-boton-icono-color);--%NS%mat-icon-button-state-layer-color: var(--%NS%cabecera-boton-capa-color);--%NS%mat-icon-button-hover-state-layer-opacity: var(--%NS%cabecera-boton-capa-opacidad);--%NS%mat-icon-button-pressed-state-layer-opacity: var(--%NS%cabecera-boton-capa-opacidad)}.c-cabecera__titulo[_ngcontent-%COMP%]{font-size:var(--%NS%cabecera-titulo-font-size);font-weight:var(--%NS%cabecera-titulo-font-weight);color:var(--%NS%cabecera-titulo-color)}.c-cabecera__sub[_ngcontent-%COMP%]{margin-left:var(--%NS%cabecera-sub-margen);font-size:var(--%NS%cabecera-sub-font-size);font-weight:var(--%NS%cabecera-sub-font-weight);color:var(--%NS%cabecera-sub-color)}.c-cabecera__estado[_ngcontent-%COMP%]{margin-left:auto;font-size:var(--%NS%cabecera-estado-font-size);color:var(--%NS%cabecera-estado-color)}.c-cabecera__estado[_ngcontent-%COMP%]:before{content:"";display:inline-block;width:var(--%NS%cabecera-punto-tamano);height:var(--%NS%cabecera-punto-tamano);margin-right:var(--%NS%cabecera-estado-separacion);vertical-align:middle;border-radius:50%;background:currentColor;box-shadow:0 0 0 var(--%NS%cabecera-punto-halo-ancho) color-mix(in srgb,currentColor calc(var(--%NS%cabecera-punto-halo-opacidad) * 100%),transparent)}@media(min-width:992px){.c-cabecera__menu[_ngcontent-%COMP%]{display:none}}`]})};var Ce=new E(`ListOption`);var ei=(()=>{class i{_elementRef=p(se$1);static ɵfac=function(e){return new(e||i)};static ɵdir=xe$1({type:i,selectors:[[``,`matListItemTitle`,``]],hostAttrs:[1,`mat-mdc-list-item-title`,`mdc-list-item__primary-text`]})}return i})();var Me=(()=>{class i{_elementRef=p(se$1);static ɵfac=function(e){return new(e||i)};static ɵdir=xe$1({type:i,selectors:[[``,`matListItemLine`,``]],hostAttrs:[1,`mat-mdc-list-item-line`,`mdc-list-item__secondary-text`]})}return i})();var ni=(()=>{class i{static ɵfac=function(e){return new(e||i)};static ɵdir=xe$1({type:i,selectors:[[``,`matListItemMeta`,``]],hostAttrs:[1,`mat-mdc-list-item-meta`,`mdc-list-item__end`]})}return i})();var re=(()=>{class i{_listOption=p(Ce,{optional:!0});_isAlignedAtStart(){return!this._listOption||this._listOption?._getTogglePosition()===`after`}static ɵfac=function(e){return new(e||i)};static ɵdir=xe$1({type:i,hostVars:4,hostBindings:function(e,n){e&2&&Ki(`mdc-list-item__start`,n._isAlignedAtStart())(`mdc-list-item__end`,!n._isAlignedAtStart())}})}return i})();var ze=(()=>{class i extends re{static ɵfac=(()=>{let t;return function(n){return(t||(t=zi(i)))(n||i)}})();static ɵdir=xe$1({type:i,selectors:[[``,`matListItemAvatar`,``]],hostAttrs:[1,`mat-mdc-list-item-avatar`],features:[Zi]})}return i})();var ai=(()=>{class i extends re{static ɵfac=(()=>{let t;return function(n){return(t||(t=zi(i)))(n||i)}})();static ɵdir=xe$1({type:i,selectors:[[``,`matListItemIcon`,``]],hostAttrs:[1,`mat-mdc-list-item-icon`],features:[Zi]})}return i})();var De=new E(`MAT_LIST_CONFIG`);var ii=(()=>{class i{_isNonInteractive=!0;get disableRipple(){return this._disableRipple}set disableRipple(t){this._disableRipple=Wi(t)}_disableRipple=!1;get disabled(){return this._disabled()}set disabled(t){this._disabled.set(Wi(t))}_disabled=$(!1);_defaultOptions=p(De,{optional:!0});static ɵfac=function(e){return new(e||i)};static ɵdir=xe$1({type:i,hostVars:1,hostBindings:function(e,n){e&2&&Sr(`aria-disabled`,n.disabled)},inputs:{disableRipple:`disableRipple`,disabled:`disabled`}})}return i})();var Ee=(()=>{class i{_elementRef=p(se$1);_ngZone=p(K);_listBase=p(ii,{optional:!0});_platform=p(Lr);_hostElement;_isButtonElement;_noopAnimations=z();_avatars;_icons;set lines(t){this._explicitLines=V0(t,null),this._updateItemLines(!1)}_explicitLines=null;get disableRipple(){return this.disabled||this._disableRipple||this._noopAnimations||!!this._listBase?.disableRipple}set disableRipple(t){this._disableRipple=Wi(t)}_disableRipple=!1;get disabled(){return this._disabled()||!!this._listBase?.disabled}set disabled(t){this._disabled.set(Wi(t))}_disabled=$(!1);_subscriptions=new z$1;_rippleRenderer=null;_hasUnscopedTextContent=!1;rippleConfig;get rippleDisabled(){return this.disableRipple||!!this.rippleConfig.disabled}constructor(){p(Bl).load(On);let t=p(le$1,{optional:!0});this.rippleConfig=t||{},this._hostElement=this._elementRef.nativeElement,this._isButtonElement=this._hostElement.nodeName.toLowerCase()===`button`,this._listBase&&!this._listBase._isNonInteractive&&this._initInteractiveListItem(),this._isButtonElement&&!this._hostElement.hasAttribute(`type`)&&this._hostElement.setAttribute(`type`,`button`)}ngAfterViewInit(){this._monitorProjectedLinesAndTitle(),this._updateItemLines(!0)}ngOnDestroy(){this._subscriptions.unsubscribe(),this._rippleRenderer!==null&&this._rippleRenderer._removeTriggerEvents()}_hasIconOrAvatar(){return!!(this._avatars.length||this._icons.length)}_initInteractiveListItem(){this._hostElement.classList.add(`mat-mdc-list-item-interactive`),this._rippleRenderer=new ft(this,this._ngZone,this._hostElement,this._platform,p(Y)),this._rippleRenderer.setupTriggerEvents(this._hostElement)}_monitorProjectedLinesAndTitle(){this._ngZone.runOutsideAngular(()=>{this._subscriptions.add(EC(this._lines.changes,this._titles.changes).subscribe(()=>this._updateItemLines(!1)))})}_updateItemLines(t){if(!this._lines||!this._titles||!this._unscopedContent)return;t&&this._checkDomForUnscopedTextContent();let e=this._explicitLines??this._inferLinesFromContent(),n=this._unscopedContent.nativeElement;if(this._hostElement.classList.toggle(`mat-mdc-list-item-single-line`,e<=1),this._hostElement.classList.toggle(`mdc-list-item--with-one-line`,e<=1),this._hostElement.classList.toggle(`mdc-list-item--with-two-lines`,e===2),this._hostElement.classList.toggle(`mdc-list-item--with-three-lines`,e===3),this._hasUnscopedTextContent){let r=this._titles.length===0&&e===1;n.classList.toggle(`mdc-list-item__primary-text`,r),n.classList.toggle(`mdc-list-item__secondary-text`,!r)}else n.classList.remove(`mdc-list-item__primary-text`),n.classList.remove(`mdc-list-item__secondary-text`)}_inferLinesFromContent(){let t=this._titles.length+this._lines.length;return this._hasUnscopedTextContent&&(t+=1),t}_checkDomForUnscopedTextContent(){this._hasUnscopedTextContent=Array.from(this._unscopedContent.nativeElement.childNodes).filter(t=>t.nodeType!==t.COMMENT_NODE).some(t=>!!(t.textContent&&t.textContent.trim()))}static ɵfac=function(e){return new(e||i)};static ɵdir=xe$1({type:i,contentQueries:function(e,n,r){if(e&1&&Lc(r,ze,4)(r,ai,4),e&2){let c;Fc(c=jc())&&(n._avatars=c),Fc(c=jc())&&(n._icons=c)}},hostVars:4,hostBindings:function(e,n){e&2&&(Sr(`aria-disabled`,n.disabled)(`disabled`,n._isButtonElement&&n.disabled||null),Ki(`mdc-list-item--disabled`,n.disabled))},inputs:{lines:`lines`,disableRipple:`disableRipple`,disabled:`disabled`}})}return i})();var oe=(()=>{class i extends Ee{_lines;_titles;_meta;_unscopedContent;_itemText;get activated(){return this._activated}set activated(t){this._activated=Wi(t)}_activated=!1;_getAriaCurrent(){return this._hostElement.nodeName===`A`&&this._activated?`page`:null}_hasBothLeadingAndTrailing(){return this._meta.length!==0&&(this._avatars.length!==0||this._icons.length!==0)}static ɵfac=(()=>{let t;return function(n){return(t||(t=zi(i)))(n||i)}})();static ɵcmp=(function(){let t=[`unscopedContent`],e=[`text`],n=[[[``,`matListItemAvatar`,``],[``,`matListItemIcon`,``]],[[``,`matListItemTitle`,``]],[[``,`matListItemLine`,``]],`*`,[[``,`matListItemMeta`,``]],[[`mat-divider`]]];return Bt({type:i,selectors:[[`mat-list-item`],[`a`,`mat-list-item`,``],[`button`,`mat-list-item`,``]],contentQueries:function(p,m,f){if(p&1&&Lc(f,Me,5)(f,ei,5)(f,ni,5),p&2){let v;Fc(v=jc())&&(m._lines=v),Fc(v=jc())&&(m._titles=v),Fc(v=jc())&&(m._meta=v)}},viewQuery:function(p,m){if(p&1&&Mh(t,5)(e,5),p&2){let f;Fc(f=jc())&&(m._unscopedContent=f.first),Fc(f=jc())&&(m._itemText=f.first)}},hostAttrs:[1,`mat-mdc-list-item`,`mdc-list-item`],hostVars:13,hostBindings:function(p,m){p&2&&(Sr(`aria-current`,m._getAriaCurrent()),Ki(`mdc-list-item--activated`,m.activated)(`mdc-list-item--with-leading-avatar`,m._avatars.length!==0)(`mdc-list-item--with-leading-icon`,m._icons.length!==0)(`mdc-list-item--with-trailing-meta`,m._meta.length!==0)(`mat-mdc-list-item-both-leading-and-trailing`,m._hasBothLeadingAndTrailing())(`_mat-animation-noopable`,m._noopAnimations))},inputs:{activated:`activated`},exportAs:[`matListItem`],features:[Zi],ngContentSelectors:[`[matListItemAvatar],[matListItemIcon]`,`[matListItemTitle]`,`[matListItemLine]`,`*`,`[matListItemMeta]`,`mat-divider`],decls:10,vars:0,consts:[[`unscopedContent`,``],[1,`mdc-list-item__content`],[1,`mat-mdc-list-item-unscoped-content`,3,`cdkObserveContent`],[1,`mat-focus-indicator`]],template:function(p,m){p&1&&(kc(n),Pc(0),gc(1,`span`,1),Pc(2,1),Pc(3,2),gc(4,`span`,2,0),Oc(`cdkObserveContent`,function(){return m._updateItemLines(!0)}),Pc(6,3),bh()(),Pc(7,4),Pc(8,5),Nc(9,`div`,3))},dependencies:[Qo],encapsulation:2})})()}return i})();var se=(()=>{class i extends ii{_isNonInteractive=!1;static ɵfac=(()=>{let t;return function(n){return(t||(t=zi(i)))(n||i)}})();static ɵcmp=(function(){return Bt({type:i,selectors:[[`mat-nav-list`]],hostAttrs:[`role`,`navigation`,1,`mat-mdc-nav-list`,`mat-mdc-list-base`,`mdc-list`],exportAs:[`matNavList`],features:[xh([{provide:ii,useExisting:i}]),Zi],ngContentSelectors:[`*`],decls:1,vars:0,template:function(n,r){n&1&&(kc(),Pc(0))},styles:[`.mdc-list {
  margin: 0;
  padding: 8px 0;
  list-style-type: none;
}
.mdc-list:focus {
  outline: none;
}

.mdc-list-item {
  display: flex;
  position: relative;
  justify-content: flex-start;
  overflow: hidden;
  padding: 0;
  align-items: stretch;
  cursor: pointer;
  padding-left: 16px;
  padding-right: 16px;
  background-color: var(--%NS%mat-list-list-item-container-color, transparent);
  border-radius: var(--%NS%mat-list-list-item-container-shape, var(--%NS%mat-sys-corner-none));
}
.mdc-list-item.mdc-list-item--selected {
  background-color: var(--%NS%mat-list-list-item-selected-container-color);
}
.mdc-list-item:focus {
  outline: 0;
}
.mdc-list-item.mdc-list-item--disabled {
  cursor: auto;
}
.mdc-list-item.mdc-list-item--with-one-line {
  height: var(--%NS%mat-list-list-item-one-line-container-height, 48px);
}
.mdc-list-item.mdc-list-item--with-one-line .mdc-list-item__start {
  align-self: center;
  margin-top: 0;
}
.mdc-list-item.mdc-list-item--with-one-line .mdc-list-item__end {
  align-self: center;
  margin-top: 0;
}
.mdc-list-item.mdc-list-item--with-two-lines {
  height: var(--%NS%mat-list-list-item-two-line-container-height, 64px);
}
.mdc-list-item.mdc-list-item--with-two-lines .mdc-list-item__start {
  align-self: flex-start;
  margin-top: 16px;
}
.mdc-list-item.mdc-list-item--with-two-lines .mdc-list-item__end {
  align-self: center;
  margin-top: 0;
}
.mdc-list-item.mdc-list-item--with-three-lines {
  height: var(--%NS%mat-list-list-item-three-line-container-height, 88px);
}
.mdc-list-item.mdc-list-item--with-three-lines .mdc-list-item__start {
  align-self: flex-start;
  margin-top: 16px;
}
.mdc-list-item.mdc-list-item--with-three-lines .mdc-list-item__end {
  align-self: flex-start;
  margin-top: 16px;
}
.mdc-list-item.mdc-list-item--%NS%selected::before, .mdc-list-item.mdc-list-item--%NS%selected:focus::before, .mdc-list-item:not(.mdc-list-item--selected):focus::before {
  position: absolute;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  top: 0;
  left: 0;
  content: "";
  pointer-events: none;
}

a.mdc-list-item {
  color: inherit;
  text-decoration: none;
}

.mdc-list-item__start {
  fill: currentColor;
  flex-shrink: 0;
  pointer-events: none;
}
.mdc-list-item--with-leading-icon .mdc-list-item__start {
  color: var(--%NS%mat-list-list-item-leading-icon-color, var(--%NS%mat-sys-on-surface-variant));
  width: var(--%NS%mat-list-list-item-leading-icon-size, 24px);
  height: var(--%NS%mat-list-list-item-leading-icon-size, 24px);
  margin-left: 16px;
  margin-right: 32px;
}
[dir=rtl] .mdc-list-item--with-leading-icon .mdc-list-item__start {
  margin-left: 32px;
  margin-right: 16px;
}
.mdc-list-item--%NS%with-leading-icon:hover .mdc-list-item__start {
  color: var(--%NS%mat-list-list-item-hover-leading-icon-color);
}
.mdc-list-item--with-leading-avatar .mdc-list-item__start {
  width: var(--%NS%mat-list-list-item-leading-avatar-size, 40px);
  height: var(--%NS%mat-list-list-item-leading-avatar-size, 40px);
  margin-left: 16px;
  margin-right: 16px;
  border-radius: 50%;
}
.mdc-list-item--with-leading-avatar .mdc-list-item__start, [dir=rtl] .mdc-list-item--with-leading-avatar .mdc-list-item__start {
  margin-left: 16px;
  margin-right: 16px;
  border-radius: 50%;
}

.mdc-list-item__end {
  flex-shrink: 0;
  pointer-events: none;
}
.mdc-list-item--with-trailing-meta .mdc-list-item__end {
  font-family: var(--%NS%mat-list-list-item-trailing-supporting-text-font, var(--%NS%mat-sys-label-small-font));
  line-height: var(--%NS%mat-list-list-item-trailing-supporting-text-line-height, var(--%NS%mat-sys-label-small-line-height));
  font-size: var(--%NS%mat-list-list-item-trailing-supporting-text-size, var(--%NS%mat-sys-label-small-size));
  font-weight: var(--%NS%mat-list-list-item-trailing-supporting-text-weight, var(--%NS%mat-sys-label-small-weight));
  letter-spacing: var(--%NS%mat-list-list-item-trailing-supporting-text-tracking, var(--%NS%mat-sys-label-small-tracking));
}
.mdc-list-item--with-trailing-icon .mdc-list-item__end {
  color: var(--%NS%mat-list-list-item-trailing-icon-color, var(--%NS%mat-sys-on-surface-variant));
  width: var(--%NS%mat-list-list-item-trailing-icon-size, 24px);
  height: var(--%NS%mat-list-list-item-trailing-icon-size, 24px);
}
.mdc-list-item--%NS%with-trailing-icon:hover .mdc-list-item__end {
  color: var(--%NS%mat-list-list-item-hover-trailing-icon-color);
}
.mdc-list-item.mdc-list-item--with-trailing-meta .mdc-list-item__end {
  color: var(--%NS%mat-list-list-item-trailing-supporting-text-color, var(--%NS%mat-sys-on-surface-variant));
}
.mdc-list-item--selected.mdc-list-item--with-trailing-icon .mdc-list-item__end {
  color: var(--%NS%mat-list-list-item-selected-trailing-icon-color, var(--%NS%mat-sys-primary));
}

.mdc-list-item__content {
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
  align-self: center;
  flex: 1;
  pointer-events: none;
}
.mdc-list-item--with-two-lines .mdc-list-item__content, .mdc-list-item--with-three-lines .mdc-list-item__content {
  align-self: stretch;
}

.mdc-list-item__primary-text {
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
  color: var(--%NS%mat-list-list-item-label-text-color, var(--%NS%mat-sys-on-surface));
  font-family: var(--%NS%mat-list-list-item-label-text-font, var(--%NS%mat-sys-body-large-font));
  line-height: var(--%NS%mat-list-list-item-label-text-line-height, var(--%NS%mat-sys-body-large-line-height));
  font-size: var(--%NS%mat-list-list-item-label-text-size, var(--%NS%mat-sys-body-large-size));
  font-weight: var(--%NS%mat-list-list-item-label-text-weight, var(--%NS%mat-sys-body-large-weight));
  letter-spacing: var(--%NS%mat-list-list-item-label-text-tracking, var(--%NS%mat-sys-body-large-tracking));
}
.mdc-list-item:hover .mdc-list-item__primary-text {
  color: var(--%NS%mat-list-list-item-hover-label-text-color, var(--%NS%mat-sys-on-surface));
}
.mdc-list-item:focus .mdc-list-item__primary-text {
  color: var(--%NS%mat-list-list-item-focus-label-text-color, var(--%NS%mat-sys-on-surface));
}
.mdc-list-item--with-two-lines .mdc-list-item__primary-text, .mdc-list-item--with-three-lines .mdc-list-item__primary-text {
  display: block;
  margin-top: 0;
  line-height: normal;
  margin-bottom: -20px;
}
.mdc-list-item--with-two-lines .mdc-list-item__primary-text::before, .mdc-list-item--with-three-lines .mdc-list-item__primary-text::before {
  display: inline-block;
  width: 0;
  height: 28px;
  content: "";
  vertical-align: 0;
}
.mdc-list-item--with-two-lines .mdc-list-item__primary-text::after, .mdc-list-item--with-three-lines .mdc-list-item__primary-text::after {
  display: inline-block;
  width: 0;
  height: 20px;
  content: "";
  vertical-align: -20px;
}

.mdc-list-item__secondary-text {
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
  display: block;
  margin-top: 0;
  color: var(--%NS%mat-list-list-item-supporting-text-color, var(--%NS%mat-sys-on-surface-variant));
  font-family: var(--%NS%mat-list-list-item-supporting-text-font, var(--%NS%mat-sys-body-medium-font));
  line-height: var(--%NS%mat-list-list-item-supporting-text-line-height, var(--%NS%mat-sys-body-medium-line-height));
  font-size: var(--%NS%mat-list-list-item-supporting-text-size, var(--%NS%mat-sys-body-medium-size));
  font-weight: var(--%NS%mat-list-list-item-supporting-text-weight, var(--%NS%mat-sys-body-medium-weight));
  letter-spacing: var(--%NS%mat-list-list-item-supporting-text-tracking, var(--%NS%mat-sys-body-medium-tracking));
}
.mdc-list-item__secondary-text::before {
  display: inline-block;
  width: 0;
  height: 20px;
  content: "";
  vertical-align: 0;
}
.mdc-list-item--with-three-lines .mdc-list-item__secondary-text {
  white-space: normal;
  line-height: 20px;
}
.mdc-list-item--with-overline .mdc-list-item__secondary-text {
  white-space: nowrap;
  line-height: auto;
}

.mdc-list-item--with-leading-radio.mdc-list-item,
.mdc-list-item--with-leading-checkbox.mdc-list-item,
.mdc-list-item--with-leading-icon.mdc-list-item,
.mdc-list-item--with-leading-avatar.mdc-list-item {
  padding-left: 0;
  padding-right: 16px;
}
[dir=rtl] .mdc-list-item--with-leading-radio.mdc-list-item,
[dir=rtl] .mdc-list-item--with-leading-checkbox.mdc-list-item,
[dir=rtl] .mdc-list-item--with-leading-icon.mdc-list-item,
[dir=rtl] .mdc-list-item--with-leading-avatar.mdc-list-item {
  padding-left: 16px;
  padding-right: 0;
}
.mdc-list-item--with-leading-radio.mdc-list-item--with-two-lines .mdc-list-item__primary-text,
.mdc-list-item--with-leading-checkbox.mdc-list-item--with-two-lines .mdc-list-item__primary-text,
.mdc-list-item--with-leading-icon.mdc-list-item--with-two-lines .mdc-list-item__primary-text,
.mdc-list-item--with-leading-avatar.mdc-list-item--with-two-lines .mdc-list-item__primary-text {
  display: block;
  margin-top: 0;
  line-height: normal;
  margin-bottom: -20px;
}
.mdc-list-item--with-leading-radio.mdc-list-item--with-two-lines .mdc-list-item__primary-text::before,
.mdc-list-item--with-leading-checkbox.mdc-list-item--with-two-lines .mdc-list-item__primary-text::before,
.mdc-list-item--with-leading-icon.mdc-list-item--with-two-lines .mdc-list-item__primary-text::before,
.mdc-list-item--with-leading-avatar.mdc-list-item--with-two-lines .mdc-list-item__primary-text::before {
  display: inline-block;
  width: 0;
  height: 32px;
  content: "";
  vertical-align: 0;
}
.mdc-list-item--with-leading-radio.mdc-list-item--with-two-lines .mdc-list-item__primary-text::after,
.mdc-list-item--with-leading-checkbox.mdc-list-item--with-two-lines .mdc-list-item__primary-text::after,
.mdc-list-item--with-leading-icon.mdc-list-item--with-two-lines .mdc-list-item__primary-text::after,
.mdc-list-item--with-leading-avatar.mdc-list-item--with-two-lines .mdc-list-item__primary-text::after {
  display: inline-block;
  width: 0;
  height: 20px;
  content: "";
  vertical-align: -20px;
}
.mdc-list-item--with-leading-radio.mdc-list-item--with-two-lines.mdc-list-item--with-trailing-meta .mdc-list-item__end,
.mdc-list-item--with-leading-checkbox.mdc-list-item--with-two-lines.mdc-list-item--with-trailing-meta .mdc-list-item__end,
.mdc-list-item--with-leading-icon.mdc-list-item--with-two-lines.mdc-list-item--with-trailing-meta .mdc-list-item__end,
.mdc-list-item--with-leading-avatar.mdc-list-item--with-two-lines.mdc-list-item--with-trailing-meta .mdc-list-item__end {
  display: block;
  margin-top: 0;
  line-height: normal;
}
.mdc-list-item--with-leading-radio.mdc-list-item--with-two-lines.mdc-list-item--with-trailing-meta .mdc-list-item__end::before,
.mdc-list-item--with-leading-checkbox.mdc-list-item--with-two-lines.mdc-list-item--with-trailing-meta .mdc-list-item__end::before,
.mdc-list-item--with-leading-icon.mdc-list-item--with-two-lines.mdc-list-item--with-trailing-meta .mdc-list-item__end::before,
.mdc-list-item--with-leading-avatar.mdc-list-item--with-two-lines.mdc-list-item--with-trailing-meta .mdc-list-item__end::before {
  display: inline-block;
  width: 0;
  height: 32px;
  content: "";
  vertical-align: 0;
}

.mdc-list-item--with-trailing-icon.mdc-list-item, [dir=rtl] .mdc-list-item--with-trailing-icon.mdc-list-item {
  padding-left: 0;
  padding-right: 0;
}
.mdc-list-item--with-trailing-icon .mdc-list-item__end {
  margin-left: 16px;
  margin-right: 16px;
}

.mdc-list-item--with-trailing-meta.mdc-list-item {
  padding-left: 16px;
  padding-right: 0;
}
[dir=rtl] .mdc-list-item--with-trailing-meta.mdc-list-item {
  padding-left: 0;
  padding-right: 16px;
}
.mdc-list-item--with-trailing-meta .mdc-list-item__end {
  -webkit-user-select: none;
  user-select: none;
  margin-left: 28px;
  margin-right: 16px;
}
[dir=rtl] .mdc-list-item--with-trailing-meta .mdc-list-item__end {
  margin-left: 16px;
  margin-right: 28px;
}
.mdc-list-item--with-trailing-meta.mdc-list-item--with-three-lines .mdc-list-item__end, .mdc-list-item--with-trailing-meta.mdc-list-item--with-two-lines .mdc-list-item__end {
  display: block;
  line-height: normal;
  align-self: flex-start;
  margin-top: 0;
}
.mdc-list-item--with-trailing-meta.mdc-list-item--with-three-lines .mdc-list-item__end::before, .mdc-list-item--with-trailing-meta.mdc-list-item--with-two-lines .mdc-list-item__end::before {
  display: inline-block;
  width: 0;
  height: 28px;
  content: "";
  vertical-align: 0;
}

.mdc-list-item--with-leading-radio .mdc-list-item__start,
.mdc-list-item--with-leading-checkbox .mdc-list-item__start {
  margin-left: 8px;
  margin-right: 24px;
}
[dir=rtl] .mdc-list-item--with-leading-radio .mdc-list-item__start,
[dir=rtl] .mdc-list-item--with-leading-checkbox .mdc-list-item__start {
  margin-left: 24px;
  margin-right: 8px;
}
.mdc-list-item--with-leading-radio.mdc-list-item--with-two-lines .mdc-list-item__start,
.mdc-list-item--with-leading-checkbox.mdc-list-item--with-two-lines .mdc-list-item__start {
  align-self: flex-start;
  margin-top: 8px;
}

.mdc-list-item--with-trailing-radio.mdc-list-item,
.mdc-list-item--with-trailing-checkbox.mdc-list-item {
  padding-left: 16px;
  padding-right: 0;
}
[dir=rtl] .mdc-list-item--with-trailing-radio.mdc-list-item,
[dir=rtl] .mdc-list-item--with-trailing-checkbox.mdc-list-item {
  padding-left: 0;
  padding-right: 16px;
}
.mdc-list-item--with-trailing-radio.mdc-list-item--with-leading-icon, .mdc-list-item--with-trailing-radio.mdc-list-item--with-leading-avatar,
.mdc-list-item--with-trailing-checkbox.mdc-list-item--with-leading-icon,
.mdc-list-item--with-trailing-checkbox.mdc-list-item--with-leading-avatar {
  padding-left: 0;
}
[dir=rtl] .mdc-list-item--with-trailing-radio.mdc-list-item--with-leading-icon, [dir=rtl] .mdc-list-item--with-trailing-radio.mdc-list-item--with-leading-avatar,
[dir=rtl] .mdc-list-item--with-trailing-checkbox.mdc-list-item--with-leading-icon,
[dir=rtl] .mdc-list-item--with-trailing-checkbox.mdc-list-item--with-leading-avatar {
  padding-right: 0;
}
.mdc-list-item--with-trailing-radio .mdc-list-item__end,
.mdc-list-item--with-trailing-checkbox .mdc-list-item__end {
  margin-left: 24px;
  margin-right: 8px;
}
[dir=rtl] .mdc-list-item--with-trailing-radio .mdc-list-item__end,
[dir=rtl] .mdc-list-item--with-trailing-checkbox .mdc-list-item__end {
  margin-left: 8px;
  margin-right: 24px;
}
.mdc-list-item--with-trailing-radio.mdc-list-item--with-three-lines .mdc-list-item__end,
.mdc-list-item--with-trailing-checkbox.mdc-list-item--with-three-lines .mdc-list-item__end {
  align-self: flex-start;
  margin-top: 8px;
}

.mdc-list-group__subheader {
  margin: 0.75rem 16px;
}

.mdc-list-item--disabled .mdc-list-item__start,
.mdc-list-item--disabled .mdc-list-item__content,
.mdc-list-item--disabled .mdc-list-item__end {
  opacity: 1;
}
.mdc-list-item--disabled .mdc-list-item__primary-text,
.mdc-list-item--disabled .mdc-list-item__secondary-text {
  opacity: var(--%NS%mat-list-list-item-disabled-label-text-opacity, 0.3);
}
.mdc-list-item--disabled.mdc-list-item--with-leading-icon .mdc-list-item__start {
  color: var(--%NS%mat-list-list-item-disabled-leading-icon-color, var(--%NS%mat-sys-on-surface));
  opacity: var(--%NS%mat-list-list-item-disabled-leading-icon-opacity, 0.38);
}
.mdc-list-item--disabled.mdc-list-item--with-trailing-icon .mdc-list-item__end {
  color: var(--%NS%mat-list-list-item-disabled-trailing-icon-color, var(--%NS%mat-sys-on-surface));
  opacity: var(--%NS%mat-list-list-item-disabled-trailing-icon-opacity, 0.38);
}

.mat-mdc-list-item.mat-mdc-list-item-both-leading-and-trailing, [dir=rtl] .mat-mdc-list-item.mat-mdc-list-item-both-leading-and-trailing {
  padding-left: 0;
  padding-right: 0;
}

.mdc-list-item.mdc-list-item--disabled .mdc-list-item__primary-text {
  color: var(--%NS%mat-list-list-item-disabled-label-text-color, var(--%NS%mat-sys-on-surface));
}

.mdc-list-item:hover::before {
  background-color: var(--%NS%mat-list-list-item-hover-state-layer-color, var(--%NS%mat-sys-on-surface));
  opacity: var(--%NS%mat-list-list-item-hover-state-layer-opacity, var(--%NS%mat-sys-hover-state-layer-opacity));
}

.mdc-list-item.mdc-list-item--%NS%disabled::before {
  background-color: var(--%NS%mat-list-list-item-disabled-state-layer-color, var(--%NS%mat-sys-on-surface));
  opacity: var(--%NS%mat-list-list-item-disabled-state-layer-opacity, var(--%NS%mat-sys-focus-state-layer-opacity));
}

.mdc-list-item:focus::before {
  background-color: var(--%NS%mat-list-list-item-focus-state-layer-color, var(--%NS%mat-sys-on-surface));
  opacity: var(--%NS%mat-list-list-item-focus-state-layer-opacity, var(--%NS%mat-sys-focus-state-layer-opacity));
}

.mdc-list-item--disabled .mdc-radio,
.mdc-list-item--disabled .mdc-checkbox {
  opacity: var(--%NS%mat-list-list-item-disabled-label-text-opacity, 0.3);
}

.mdc-list-item--with-leading-avatar .mat-mdc-list-item-avatar {
  border-radius: var(--%NS%mat-list-list-item-leading-avatar-shape, var(--%NS%mat-sys-corner-full));
  background-color: var(--%NS%mat-list-list-item-leading-avatar-color, var(--%NS%mat-sys-primary-container));
}

.mat-mdc-list-item-icon {
  font-size: var(--%NS%mat-list-list-item-leading-icon-size, 24px);
}

@media (forced-colors: active) {
  a.mdc-list-item--%NS%activated::after {
    content: "";
    position: absolute;
    top: 50%;
    right: 16px;
    transform: translateY(-50%);
    width: 10px;
    height: 0;
    border-bottom: solid 10px;
    border-radius: 10px;
  }
  a.mdc-list-item--activated [dir=rtl]::after {
    right: auto;
    left: 16px;
  }
}

.mat-mdc-list-base {
  display: block;
}
.mat-mdc-list-base .mdc-list-item__start,
.mat-mdc-list-base .mdc-list-item__end,
.mat-mdc-list-base .mdc-list-item__content {
  pointer-events: auto;
}

.mat-mdc-list-item,
.mat-mdc-list-option {
  width: 100%;
  box-sizing: border-box;
  -webkit-tap-highlight-color: transparent;
}
.mat-mdc-list-item:not(.mat-mdc-list-item-interactive),
.mat-mdc-list-option:not(.mat-mdc-list-item-interactive) {
  cursor: default;
}
.mat-mdc-list-item .mat-divider-inset,
.mat-mdc-list-option .mat-divider-inset {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
}
.mat-mdc-list-item .mat-mdc-list-item-avatar ~ .mat-divider-inset,
.mat-mdc-list-option .mat-mdc-list-item-avatar ~ .mat-divider-inset {
  margin-left: 72px;
}
[dir=rtl] .mat-mdc-list-item .mat-mdc-list-item-avatar ~ .mat-divider-inset,
[dir=rtl] .mat-mdc-list-option .mat-mdc-list-item-avatar ~ .mat-divider-inset {
  margin-right: 72px;
}

.mat-mdc-list-item-interactive::before {
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  position: absolute;
  content: "";
  opacity: 0;
  pointer-events: none;
  border-radius: inherit;
}

.mat-mdc-list-item > .mat-focus-indicator {
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  position: absolute;
  pointer-events: none;
}
.mat-mdc-list-item:focus-visible > .mat-focus-indicator::before {
  content: "";
}

.mat-mdc-list-item.mdc-list-item--with-three-lines .mat-mdc-list-item-line.mdc-list-item__secondary-text {
  white-space: nowrap;
  line-height: normal;
}
.mat-mdc-list-item.mdc-list-item--with-three-lines .mat-mdc-list-item-unscoped-content.mdc-list-item__secondary-text {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

mat-action-list button {
  background: none;
  color: inherit;
  border: none;
  font: inherit;
  outline: inherit;
  -webkit-tap-highlight-color: transparent;
  text-align: start;
}
mat-action-list button::-moz-focus-inner {
  border: 0;
}

.mdc-list-item--with-leading-icon .mdc-list-item__start {
  margin-inline-start: var(--%NS%mat-list-list-item-leading-icon-start-space, 16px);
  margin-inline-end: var(--%NS%mat-list-list-item-leading-icon-end-space, 16px);
}

.mat-mdc-nav-list .mat-mdc-list-item {
  border-radius: var(--%NS%mat-list-active-indicator-shape, var(--%NS%mat-sys-corner-full));
  --%NS%mat-focus-indicator-border-radius: var(--%NS%mat-list-active-indicator-shape, var(--%NS%mat-sys-corner-full));
}
.mat-mdc-nav-list .mat-mdc-list-item.mdc-list-item--activated {
  background-color: var(--%NS%mat-list-active-indicator-color, var(--%NS%mat-sys-secondary-container));
}
`],encapsulation:2})})()}return i})();var zt=[{id:`progreso`,titulo:`Progreso`,icono:`donut_large`},{id:`contexto`,titulo:`Contexto`,icono:`description`},{id:`requisitos`,titulo:`Requisitos`,icono:`checklist`},{id:`actores`,titulo:`Actores`,icono:`group`},{id:`entidades`,titulo:`Entidades`,icono:`database`},{id:`diagramas-entidades`,titulo:`Diagramas de entidades`,icono:`account_tree`},{id:`pantallas`,titulo:`Pantallas`,icono:`web`},{id:`diagramas-pantallas`,titulo:`Diagramas de pantallas`,icono:`schema`},{id:`casos`,titulo:`Casos de uso`,icono:`route`},{id:`reglas`,titulo:`Reglas y validaciones`,icono:`rule`},{id:`estados`,titulo:`Estados`,icono:`swap_horiz`},{id:`pendiente`,titulo:`Pendiente`,icono:`help`}];var Ie=i=>[`/`,i];var Le=(i,a)=>a.id;function Te(i,a){if(i&1&&Nc(0,`mlt-revision-progreso`,7),i&2){let t=AM().$implicit;zD(`claves`,t.claves)}}function Oe(i,a){if(i&1&&(gc(0,`span`,9),nR(1),bh()),i&2){let t=AM(2);Ki(`c-menu-lateral__n--aviso`,t.pendiente.falta()&&t.pendiente.total()),Wv(),sE(t.pendiente.texto())}}function Ae(i,a){if(i&1&&(gc(0,`span`,9),nR(1),bh()),i&2){let t=AM().$implicit;Wv(),sE(t.n)}}function Pe(i,a){if(i&1&&(gc(0,`a`,2,0)(2,`mat-icon`,4),nR(3),bh(),gc(4,`span`,5),nR(5),bh(),gc(6,`span`,6),vM(7,Te,1,1,`mlt-revision-progreso`,7),vM(8,Oe,2,3,`span`,8)(9,Ae,2,1,`span`,9),bh()()),i&2){let t=a.$implicit,e=PM(1);zD(`routerLink`,fR(6,Ie,t.id))(`activated`,e.isActive),Wv(3),sE(t.icono),Wv(2),sE(t.titulo),Wv(2),EM(t.claves?7:-1),Wv(),EM(t.id===`pendiente`?8:t.n!==null?9:-1)}}var Dt=class i{spec=p(pn);pendiente=p(v);opciones=ze$1(()=>{let a=this.spec.m,t=o(a),e={progreso:null,contexto:null,requisitos:a.requisitos.length,actores:a.actores.length,entidades:a.entidades.length,"diagramas-entidades":a.diagramasDe(`entidades`).length,pantallas:a.pantallas.length,"diagramas-pantallas":a.diagramasDe(`pantallas`).length,casos:a.casos.length,reglas:a.reglas.length,estados:a.estados.length,pendiente:null};return zt.map(n=>m(l({},n),{claves:t[n.id]??null,n:e[n.id]}))});static ɵfac=function(t){return new(t||i)};static ɵcmp=Bt({type:i,selectors:[[`mlt-menu-lateral`]],decls:37,vars:0,consts:[[`rla`,`routerLinkActive`],[1,`c-menu-lateral`],[`mat-list-item`,``,`routerLinkActive`,`c-menu-lateral__opcion--activa`,1,`c-menu-lateral__opcion`,3,`routerLink`,`activated`],[1,`c-menu-lateral__leyenda`],[`matListItemIcon`,``],[`matListItemTitle`,``,1,`c-menu-lateral__titulo`],[`matListItemMeta`,``,1,`c-menu-lateral__meta`],[3,`claves`],[1,`c-menu-lateral__n`,3,`c-menu-lateral__n--aviso`],[1,`c-menu-lateral__n`]],template:function(t,e){t&1&&(gc(0,`nav`,1)(1,`mat-nav-list`),CM(2,Pe,10,8,`a`,2,Le),bh(),gc(4,`div`,3)(5,`p`)(6,`b`),nR(7,`R`),bh(),nR(8,` requisito · `),gc(9,`b`),nR(10,`CU`),bh(),nR(11,` caso de uso · `),gc(12,`b`),nR(13,`P`),bh(),nR(14,` pantalla`),bh(),gc(15,`p`),nR(16,`En la entidad: `),gc(17,`b`),nR(18,`RES`),bh(),nR(19,` siempre · `),gc(20,`b`),nR(21,`CC`),bh(),nR(22,` calculado`),bh(),gc(23,`p`),nR(24,`En cada operación: `),gc(25,`b`),nR(26,`VAL`),bh(),nR(27,` antes · `),gc(28,`b`),nR(29,`RN`),bh(),nR(30,` después`),bh(),gc(31,`p`),nR(32,`En la pantalla: `),gc(33,`b`),nR(34,`RUI`),bh()(),gc(35,`p`),nR(36,`Pulsa cualquier chip para verlo`),bh()()()),t&2&&(Wv(2),bM(e.opciones()))},dependencies:[se,oe,ai,ei,ni,m6,Ol,R0,b],styles:[`[_nghost-%COMP%]{display:flex;flex-direction:column;min-height:100%}.c-menu-lateral[_ngcontent-%COMP%]{display:flex;flex:1 0 auto;flex-direction:column;--%NS%menu-lateral-padding-vertical: var(--%NS%mlt-sys-padding-8);--%NS%menu-lateral-padding-horizontal: var(--%NS%mlt-sys-padding-4);--%NS%menu-lateral-icono-tamano: var(--%NS%mlt-sys-icon-size-3);--%NS%menu-lateral-icono-espacio-inicio: var(--%NS%mlt-sys-padding-4);--%NS%menu-lateral-icono-espacio-fin: var(--%NS%mlt-sys-margin-4);--%NS%menu-lateral-titulo-line-height: var(--%NS%mlt-sys-line-height-normal);--%NS%menu-lateral-claro: var(--%NS%mlt-sys-color-blanco-9);--%NS%menu-lateral-foco-grosor: var(--%NS%mlt-sys-border-width-medio);--%NS%menu-lateral-foco-color: var(--%NS%mlt-sys-color-principal-6);--%NS%menu-lateral-foco-capa-opacidad: var(--%NS%mlt-sys-opacity-fantasma);--%NS%menu-lateral-opcion-padding-derecho: var(--%NS%mlt-sys-padding-4);--%NS%menu-lateral-opcion-font-size: var(--%NS%mlt-sys-font-size-5);--%NS%menu-lateral-opcion-padding-vertical: var(--%NS%mlt-sys-padding-4);--%NS%menu-lateral-opcion-separacion: var(--%NS%mlt-sys-margin-3);--%NS%menu-lateral-privateState-foco-grosor: 0;--%NS%menu-lateral-privateState-foco-color: var(--%NS%menu-lateral-foco-color);padding:var(--%NS%menu-lateral-padding-vertical) var(--%NS%menu-lateral-padding-horizontal);--%NS%mat-list-list-item-leading-icon-size: var(--%NS%menu-lateral-icono-tamano);--%NS%mat-list-list-item-leading-icon-start-space: var(--%NS%menu-lateral-icono-espacio-inicio);--%NS%mat-list-list-item-leading-icon-end-space: var(--%NS%menu-lateral-icono-espacio-fin);--%NS%mat-list-list-item-label-text-line-height: var(--%NS%menu-lateral-titulo-line-height);--%NS%mat-list-list-item-one-line-container-height: auto;--%NS%mat-list-list-item-focus-label-text-color: var(--%NS%menu-lateral-claro);--%NS%mat-list-list-item-focus-state-layer-color: var(--%NS%menu-lateral-claro);--%NS%mat-list-list-item-focus-state-layer-opacity: var(--%NS%menu-lateral-foco-capa-opacidad)}.c-menu-lateral[_ngcontent-%COMP%]   .c-menu-lateral__opcion[_ngcontent-%COMP%]{font-size:var(--%NS%menu-lateral-opcion-font-size);line-height:var(--%NS%menu-lateral-titulo-line-height);margin-bottom:var(--%NS%menu-lateral-opcion-separacion);padding-top:var(--%NS%menu-lateral-opcion-padding-vertical);padding-right:var(--%NS%menu-lateral-opcion-padding-derecho);padding-bottom:var(--%NS%menu-lateral-opcion-padding-vertical);outline:var(--%NS%menu-lateral-privateState-foco-grosor) solid var(--%NS%menu-lateral-privateState-foco-color);outline-offset:calc(-1 * var(--%NS%menu-lateral-foco-grosor))}.c-menu-lateral[_ngcontent-%COMP%]   .c-menu-lateral__opcion[_ngcontent-%COMP%]:focus-visible{--%NS%menu-lateral-privateState-foco-grosor: var(--%NS%menu-lateral-foco-grosor)}.c-menu-lateral__titulo[_ngcontent-%COMP%]{white-space:normal;text-overflow:clip}.c-menu-lateral__opcion--activa[_ngcontent-%COMP%]{--%NS%menu-lateral-privateState-foco-color: var(--%NS%menu-lateral-claro);--%NS%mat-list-list-item-label-text-color: var(--%NS%menu-lateral-claro);--%NS%mat-list-list-item-hover-label-text-color: var(--%NS%menu-lateral-claro);--%NS%mat-list-list-item-focus-label-text-color: var(--%NS%menu-lateral-claro);--%NS%mat-list-list-item-leading-icon-color: var(--%NS%menu-lateral-claro)}`,`.c-menu-lateral[_ngcontent-%COMP%]{--%NS%menu-lateral-meta-separacion: var(--%NS%mlt-sys-margin-2);--%NS%menu-lateral-meta-margen-inicio: var(--%NS%mlt-sys-margin-3);--%NS%menu-lateral-n-padding-vertical: var(--%NS%mlt-sys-padding-1);--%NS%menu-lateral-n-padding-horizontal: var(--%NS%mlt-sys-padding-3);--%NS%menu-lateral-n-font-size: var(--%NS%mlt-sys-font-size-2);--%NS%menu-lateral-n-border-radius: var(--%NS%mlt-sys-border-radius-8);--%NS%menu-lateral-n-fondo: var(--%NS%mlt-sys-color-pizarra-2);--%NS%menu-lateral-n-color: var(--%NS%mlt-sys-color-pizarra-7);--%NS%menu-lateral-n-fondo-activa: color-mix(in srgb, var(--%NS%menu-lateral-claro) calc(var(--%NS%mlt-sys-opacity-fantasma) * 100%), transparent);--%NS%menu-lateral-n-color-activa: var(--%NS%menu-lateral-claro);--%NS%menu-lateral-n-aviso-fondo: var(--%NS%mlt-sys-color-peligroso-4);--%NS%menu-lateral-leyenda-font-size: var(--%NS%mlt-sys-font-size-3);--%NS%menu-lateral-leyenda-line-height: var(--%NS%mlt-sys-line-height-relaxed);--%NS%menu-lateral-leyenda-color: var(--%NS%mlt-sys-color-pizarra-6);--%NS%menu-lateral-leyenda-negrita-color: var(--%NS%mlt-sys-color-pizarra-7);--%NS%menu-lateral-leyenda-padding: var(--%NS%mlt-sys-padding-5);--%NS%menu-lateral-leyenda-margen-superior: var(--%NS%mlt-sys-margin-9);--%NS%menu-lateral-privateState-n-fondo: var(--%NS%menu-lateral-n-fondo);--%NS%menu-lateral-privateState-n-color: var(--%NS%menu-lateral-n-color)}.c-menu-lateral[_ngcontent-%COMP%]   mlt-revision-progreso[_ngcontent-%COMP%]{--%NS%revision-progreso-texto: var(--%NS%menu-lateral-privateState-n-color);--%NS%revision-progreso-fondo: var(--%NS%menu-lateral-privateState-n-fondo);--%NS%revision-progreso-borde: transparent}.c-menu-lateral__opcion--activa[_ngcontent-%COMP%]{--%NS%menu-lateral-privateState-n-fondo: var(--%NS%menu-lateral-n-fondo-activa);--%NS%menu-lateral-privateState-n-color: var(--%NS%menu-lateral-n-color-activa)}.c-menu-lateral[_ngcontent-%COMP%]   .c-menu-lateral__meta[_ngcontent-%COMP%]{margin-left:var(--%NS%menu-lateral-meta-margen-inicio);margin-right:0}.c-menu-lateral[_ngcontent-%COMP%]   mlt-revision-progreso[_ngcontent-%COMP%]:not([hidden]) + .c-menu-lateral__n[_ngcontent-%COMP%]{margin-left:var(--%NS%menu-lateral-meta-separacion)}.c-menu-lateral__n[_ngcontent-%COMP%]{display:inline-block;padding:var(--%NS%menu-lateral-n-padding-vertical) var(--%NS%menu-lateral-n-padding-horizontal);border-radius:var(--%NS%menu-lateral-n-border-radius);font-size:var(--%NS%menu-lateral-n-font-size);background:var(--%NS%menu-lateral-privateState-n-fondo);color:var(--%NS%menu-lateral-privateState-n-color)}.c-menu-lateral__n--aviso[_ngcontent-%COMP%]{--%NS%menu-lateral-privateState-n-fondo: var(--%NS%menu-lateral-n-aviso-fondo);--%NS%menu-lateral-privateState-n-color: var(--%NS%menu-lateral-claro)}.c-menu-lateral[_ngcontent-%COMP%]   mat-nav-list[_ngcontent-%COMP%]{margin-bottom:var(--%NS%menu-lateral-leyenda-margen-superior)}.c-menu-lateral__leyenda[_ngcontent-%COMP%]{margin-top:auto;padding:var(--%NS%menu-lateral-leyenda-padding);font-size:var(--%NS%menu-lateral-leyenda-font-size);line-height:var(--%NS%menu-lateral-leyenda-line-height);color:var(--%NS%menu-lateral-leyenda-color)}.c-menu-lateral__leyenda[_ngcontent-%COMP%]   p[_ngcontent-%COMP%]{margin:0}.c-menu-lateral__leyenda[_ngcontent-%COMP%]   b[_ngcontent-%COMP%]{color:var(--%NS%menu-lateral-leyenda-negrita-color)}`]})};function Re(i,a){i&1&&(Ac(0,`span`,2),nR(1),xc()),i&2&&(Wv(),sE(a.meta.origen??`spec.md`))}var Et=class i{spec=p(pn);static ɵfac=function(t){return new(t||i)};static ɵcmp=Bt({type:i,selectors:[[`mlt-pie`]],decls:4,vars:1,consts:[[1,`c-pie`,`l-extremo`],[1,`l-extremo__area-izquierda`],[1,`l-extremo__area-derecha`]],template:function(t,e){if(t&1&&(Ac(0,`footer`,0)(1,`span`,1),nR(2,`human-markdown · el markdown es la fuente de verdad; esta vista solo la enseña`),xc(),vM(3,Re,2,1,`span`,2),xc()),t&2){let n;Wv(3),EM((n=e.spec.modelo())?3:-1,n)}},styles:[`.c-pie[_ngcontent-%COMP%]{--%NS%pie-font-size: var(--%NS%mlt-sys-font-size-3);--%NS%pie-color: var(--%NS%mlt-sys-color-pizarra-5);--%NS%pie-padding-vertical: var(--%NS%mlt-sys-padding-6);--%NS%pie-padding-horizontal: var(--%NS%mlt-sys-padding-10);--%NS%pie-borde-ancho: var(--%NS%mlt-sys-border-width-fino);--%NS%pie-borde-color: var(--%NS%mlt-sys-color-pizarra-8);flex:none;padding:var(--%NS%pie-padding-vertical) var(--%NS%pie-padding-horizontal);border-top:var(--%NS%pie-borde-ancho) solid var(--%NS%pie-borde-color);font-size:var(--%NS%pie-font-size);color:var(--%NS%pie-color)}`]})};var Be=[`*`];function Fe(i,a){i&1&&(gc(0,`mat-icon`),nR(1),bh()),i&2&&(Wv(),sE(a))}function je(i,a){i&1&&Pc(0)}var It=class i{etiqueta=ns.required();icono=ns();posicion=ns(`en-linea`);tamano=ns(`normal`);activo=ns(!1,{transform:Oe$1});deshabilitado=ns(!1,{transform:Oe$1});ask=ns();static ɵfac=function(t){return new(t||i)};static ɵcmp=Bt({type:i,selectors:[[`mlt-boton-flotante`]],inputs:{etiqueta:[1,`etiqueta`],icono:[1,`icono`],posicion:[1,`posicion`],tamano:[1,`tamano`],activo:[1,`activo`],deshabilitado:[1,`deshabilitado`],ask:[1,`ask`]},ngContentSelectors:Be,decls:3,vars:12,consts:[[`type`,`button`,1,`c-boton-flotante`,3,`title`,`disabled`]],template:function(t,e){if(t&1&&(kc(),gc(0,`button`,0),vM(1,Fe,2,1,`mat-icon`)(2,je,1,0),bh()),t&2){let n;Ki(`c-boton-flotante--fija`,e.posicion()===`fija`)(`c-boton-flotante--pequeno`,e.tamano()===`pequeno`)(`c-boton-flotante--activo`,e.activo()),zD(`title`,e.etiqueta())(`disabled`,e.deshabilitado()),Sr(`aria-label`,e.etiqueta())(`aria-pressed`,e.activo())(`data-ask`,e.ask()),Wv(),EM((n=e.icono())?1:2,n)}},dependencies:[m6],styles:[`.c-boton-flotante[_ngcontent-%COMP%]{--%NS%boton-flotante-background-color: var(--%NS%mlt-sys-color-principal-4);--%NS%boton-flotante-background-color-activo: var(--%NS%mlt-sys-color-principal-3);--%NS%boton-flotante-color: var(--%NS%mlt-sys-color-blanco-9);--%NS%boton-flotante-sombra: var(--%NS%mlt-sys-box-shadow-3);--%NS%boton-flotante-font-size: var(--%NS%mlt-sys-font-size-5);--%NS%boton-flotante-tamano-normal: var(--%NS%mlt-sys-width-11);--%NS%boton-flotante-tamano-pequeno: var(--%NS%mlt-sys-width-8);--%NS%boton-flotante-icono-normal: var(--%NS%mlt-sys-icon-size-5);--%NS%boton-flotante-icono-pequeno: var(--%NS%mlt-sys-icon-size-3);--%NS%boton-flotante-escala-hover: 1.15;--%NS%boton-flotante-transicion: var(--%NS%mlt-sys-transicion-rapida);--%NS%boton-flotante-opacidad-deshabilitado: var(--%NS%mlt-sys-opacity-deshabilitado);--%NS%boton-flotante-fija-derecha: var(--%NS%mlt-sys-margin-9);--%NS%boton-flotante-fija-abajo: var(--%NS%mlt-sys-margin-9);--%NS%boton-flotante-fija-z-index: var(--%NS%mlt-sys-z-index-fijo);--%NS%boton-flotante-privateState-tamano: var(--%NS%boton-flotante-tamano-normal);--%NS%boton-flotante-privateState-icono: var(--%NS%boton-flotante-icono-normal);--%NS%boton-flotante-privateState-background-color: var(--%NS%boton-flotante-background-color);--%NS%boton-flotante-privateState-escala: 1;--%NS%boton-flotante-privateState-opacidad: 1;--%NS%boton-flotante-privateState-cursor: pointer;display:inline-grid;place-items:center;box-sizing:border-box;width:var(--%NS%boton-flotante-privateState-tamano);height:var(--%NS%boton-flotante-privateState-tamano);padding:0;border:0;border-radius:50%;background-color:var(--%NS%boton-flotante-privateState-background-color);box-shadow:var(--%NS%boton-flotante-sombra);color:var(--%NS%boton-flotante-color);font-size:var(--%NS%boton-flotante-font-size);opacity:var(--%NS%boton-flotante-privateState-opacidad);cursor:var(--%NS%boton-flotante-privateState-cursor);transform:scale(var(--%NS%boton-flotante-privateState-escala));transition:transform var(--%NS%boton-flotante-transicion)}.c-boton-flotante[_ngcontent-%COMP%]   mat-icon[_ngcontent-%COMP%]{width:var(--%NS%boton-flotante-privateState-icono);height:var(--%NS%boton-flotante-privateState-icono);font-size:var(--%NS%boton-flotante-privateState-icono)}.c-boton-flotante--pequeno[_ngcontent-%COMP%]{--%NS%boton-flotante-privateState-tamano: var(--%NS%boton-flotante-tamano-pequeno);--%NS%boton-flotante-privateState-icono: var(--%NS%boton-flotante-icono-pequeno)}.c-boton-flotante--activo[_ngcontent-%COMP%]{--%NS%boton-flotante-privateState-background-color: var(--%NS%boton-flotante-background-color-activo)}.c-boton-flotante[_ngcontent-%COMP%]:hover:not(:disabled){--%NS%boton-flotante-privateState-escala: var(--%NS%boton-flotante-escala-hover)}.c-boton-flotante[_ngcontent-%COMP%]:disabled{--%NS%boton-flotante-privateState-opacidad: var(--%NS%boton-flotante-opacidad-deshabilitado);--%NS%boton-flotante-privateState-cursor: default}.c-boton-flotante--fija[_ngcontent-%COMP%]{position:fixed;right:var(--%NS%boton-flotante-fija-derecha);bottom:var(--%NS%boton-flotante-fija-abajo);z-index:var(--%NS%boton-flotante-fija-z-index)}`]})};var Ve=[`*`,[[``,`extra`,``]]];var qe=[`*`,`[extra]`];var Lt=class i{etiqueta=ns.required();anchoEtiqueta=ns(`normal`);mono=ns(!1,{transform:Oe$1});clases=ze$1(()=>({"c-fila-dato":!0,[`c-fila-dato--${this.anchoEtiqueta()}`]:!0,"c-fila-dato--mono":this.mono()}));static ɵfac=function(t){return new(t||i)};static ɵcmp=Bt({type:i,selectors:[[`mlt-fila-dato`]],inputs:{etiqueta:[1,`etiqueta`],anchoEtiqueta:[1,`anchoEtiqueta`],mono:[1,`mono`]},ngContentSelectors:qe,decls:6,vars:3,consts:[[1,`c-fila-dato__etiqueta`],[1,`c-fila-dato__valor`]],template:function(t,e){t&1&&(kc(Ve),Ac(0,`div`)(1,`span`,0),nR(2),xc(),Ac(3,`span`,1),Pc(4),xc(),Pc(5,1),xc()),t&2&&(Nh(e.clases()),Wv(2),sE(e.etiqueta()))},styles:[`.c-fila-dato[_ngcontent-%COMP%]{--%NS%fila-dato-ancho-estrecho: 74px;--%NS%fila-dato-ancho-normal: 88px;--%NS%fila-dato-ancho-ancho: 120px;--%NS%fila-dato-row-gap: var(--%NS%mlt-sys-margin-1);--%NS%fila-dato-column-gap: var(--%NS%mlt-sys-margin-4);--%NS%fila-dato-font-family: var(--%NS%mlt-sys-font-default);--%NS%fila-dato-font-family-mono: var(--%NS%mlt-sys-font-monospace);--%NS%fila-dato-etiqueta-font-size: var(--%NS%mlt-sys-font-size-3);--%NS%fila-dato-etiqueta-font-weight: var(--%NS%mlt-sys-font-weight-bold);--%NS%fila-dato-etiqueta-letter-spacing: var(--%NS%mlt-sys-letter-spacing-ancho);--%NS%fila-dato-etiqueta-color: var(--%NS%mlt-sys-color-pizarra-5);--%NS%fila-dato-etiqueta-padding-top: var(--%NS%mlt-sys-padding-1);--%NS%fila-dato-valor-font-size: var(--%NS%mlt-sys-font-size-5);--%NS%fila-dato-valor-line-height: var(--%NS%mlt-sys-line-height-normal);--%NS%fila-dato-privateState-ancho-etiqueta: var(--%NS%fila-dato-ancho-normal);--%NS%fila-dato-privateState-font-family: var(--%NS%fila-dato-font-family);display:grid;grid-template-columns:var(--%NS%fila-dato-privateState-ancho-etiqueta) 1fr;gap:var(--%NS%fila-dato-row-gap) var(--%NS%fila-dato-column-gap);font-family:var(--%NS%fila-dato-privateState-font-family)}.c-fila-dato__etiqueta[_ngcontent-%COMP%]{grid-row:1/span 2;padding-top:var(--%NS%fila-dato-etiqueta-padding-top);font-size:var(--%NS%fila-dato-etiqueta-font-size);font-weight:var(--%NS%fila-dato-etiqueta-font-weight);letter-spacing:var(--%NS%fila-dato-etiqueta-letter-spacing);text-transform:uppercase;color:var(--%NS%fila-dato-etiqueta-color)}.c-fila-dato__valor[_ngcontent-%COMP%]{font-size:var(--%NS%fila-dato-valor-font-size);line-height:var(--%NS%fila-dato-valor-line-height)}.c-fila-dato--estrecho[_ngcontent-%COMP%]{--%NS%fila-dato-privateState-ancho-etiqueta: var(--%NS%fila-dato-ancho-estrecho)}.c-fila-dato--normal[_ngcontent-%COMP%]{--%NS%fila-dato-privateState-ancho-etiqueta: var(--%NS%fila-dato-ancho-normal)}.c-fila-dato--ancho[_ngcontent-%COMP%]{--%NS%fila-dato-privateState-ancho-etiqueta: var(--%NS%fila-dato-ancho-ancho)}.c-fila-dato--mono[_ngcontent-%COMP%]{--%NS%fila-dato-privateState-font-family: var(--%NS%fila-dato-font-family-mono)}`]})};function Xe(i,a){i&1&&(gc(0,`span`,13),nR(1,`›`),bh())}function Qe(i,a){if(i&1&&(vM(0,Xe,2,0,`span`,13),gc(1,`mlt-chip`),nR(2),bh()),i&2){let t=a.$implicit,e=a.$index;EM(e!==0?0:-1),Wv(2),sE(t)}}var Tt=class i{datos=p(ie$1);referencia=p(B);peticion=p(rn);panel=this.peticion.panel;texto=$(``);enviando=$(!1);errores=$([]);mensaje=ze$1(()=>this.peticion.mensaje(this.datos.contexto,this.texto()||`…`));puedeEnviar=ze$1(()=>!!this.texto().trim()&&!this.enviando());constructor(){this.peticion.cargarAgente().catch(a=>this.errores.set(E6(a)))}async enviar(){if(this.puedeEnviar()){this.enviando.set(!0),this.errores.set([]);try{let a=await this.peticion.enviar(this.datos.contexto,this.texto());this.referencia.close(a)}catch(a){this.errores.set(E6(a))}finally{this.enviando.set(!1)}}}static ɵfac=function(t){return new(t||i)};static ɵcmp=Bt({type:i,selectors:[[`ng-component`]],decls:22,vars:7,consts:[[3,`titulo`],[`data-sin-robot`,``,1,`c-dialogo-peticion`,`l-flex`,`l-flex--direction-column`,`l-flex--gap-6`],[`etiqueta`,`Agente`,`anchoEtiqueta`,`estrecho`,`mono`,``],[1,`l-flex`,`l-flex--direction-column`,`l-flex--gap-2`],[1,`l-flex`,`l-flex--wrap`,`l-flex--align-items-center`,`l-flex--gap-2`],[`tipo`,`area`,`etiqueta`,`¿Qué quieres cambiar?`,`marcador`,`Ej.: que el campo id se llame identificador`,3,`valorChange`,`enviar`,`filas`,`valor`],[1,`c-dialogo-peticion__vista`],[1,`c-dialogo-peticion__resumen`],[1,`c-dialogo-peticion__vista-previa`],[3,`mensajes`],[1,`l-flex`,`l-flex--justify-content-flex-end`,`l-flex--gap-6`],[`matButton`,`outlined`,`type`,`button`,`mat-dialog-close`,``],[`matButton`,`filled`,`type`,`button`,3,`click`,`disabled`],[`aria-hidden`,`true`,1,`c-dialogo-peticion__separador`]],template:function(t,e){t&1&&(gc(0,`mlt-dialogo`,0)(1,`div`,1)(2,`mlt-fila-dato`,2),nR(3),bh(),gc(4,`div`,3)(5,`mlt-etiqueta-seccion`),nR(6,`Sobre qué`),bh(),gc(7,`div`,4),CM(8,Qe,3,2,null,null,_M),bh()(),gc(10,`mlt-campo-edicion`,5),uE(`valorChange`,function(r){return iR(e.texto,r)||(e.texto=r),r}),Oc(`enviar`,function(){return e.enviar()}),bh(),gc(11,`details`,6)(12,`summary`,7),nR(13,`Ver el texto que se enviará`),bh(),gc(14,`pre`,8),nR(15),bh()(),Nc(16,`mlt-mensajes`,9),gc(17,`div`,10)(18,`button`,11),nR(19,`Cancelar`),bh(),gc(20,`button`,12),Oc(`click`,function(){return e.enviar()}),nR(21,` Enviar `),bh()()()()),t&2&&(zD(`titulo`,`Pedir un cambio a Claude`),Wv(3),sE(e.panel()||`—`),Wv(5),bM(e.datos.contexto),Wv(2),zD(`filas`,4),lE(`valor`,e.texto),Wv(5),sE(e.mensaje()),Wv(),zD(`mensajes`,e.errores()),Wv(4),zD(`disabled`,!e.puedeEnviar()))},dependencies:[Gt$1,zn,Ht$1,Yn,fn,w,Lt,Zn],styles:[`.c-dialogo-peticion[_ngcontent-%COMP%]{--%NS%dialogo-peticion-alto-vista-previa: 240px;--%NS%dialogo-peticion-separador-color: var(--%NS%mlt-sys-color-pizarra-5);--%NS%dialogo-peticion-resumen-font-size: var(--%NS%mlt-sys-font-size-3);--%NS%dialogo-peticion-resumen-color: var(--%NS%mlt-sys-color-pizarra-5);--%NS%dialogo-peticion-resumen-color-hover: var(--%NS%mlt-sys-color-pizarra-1);--%NS%dialogo-peticion-resumen-foco-grosor: var(--%NS%mlt-sys-border-width-medio);--%NS%dialogo-peticion-resumen-foco-color: var(--%NS%mlt-sys-color-principal-4);--%NS%dialogo-peticion-resumen-margin-bottom: var(--%NS%mlt-sys-margin-4);--%NS%dialogo-peticion-vista-previa-font-family: var(--%NS%mlt-sys-font-monospace);--%NS%dialogo-peticion-vista-previa-font-size: var(--%NS%mlt-sys-font-size-3);--%NS%dialogo-peticion-vista-previa-line-height: var(--%NS%mlt-sys-line-height-normal);--%NS%dialogo-peticion-vista-previa-color: var(--%NS%mlt-sys-color-pizarra-1);--%NS%dialogo-peticion-vista-previa-fondo: var(--%NS%mlt-sys-color-pizarra-9);--%NS%dialogo-peticion-vista-previa-borde-ancho: var(--%NS%mlt-sys-border-width-fino);--%NS%dialogo-peticion-vista-previa-borde-color: var(--%NS%mlt-sys-color-pizarra-8);--%NS%dialogo-peticion-vista-previa-border-radius: var(--%NS%mlt-sys-border-radius-5);--%NS%dialogo-peticion-vista-previa-padding: var(--%NS%mlt-sys-padding-6)}.c-dialogo-peticion__separador[_ngcontent-%COMP%]{color:var(--%NS%dialogo-peticion-separador-color)}.c-dialogo-peticion__resumen[_ngcontent-%COMP%]{--%NS%dialogo-peticion-privateState-resumen-color: var(--%NS%dialogo-peticion-resumen-color);--%NS%dialogo-peticion-privateState-resumen-foco-grosor: 0;margin-bottom:var(--%NS%dialogo-peticion-resumen-margin-bottom);font-size:var(--%NS%dialogo-peticion-resumen-font-size);color:var(--%NS%dialogo-peticion-privateState-resumen-color);outline:var(--%NS%dialogo-peticion-privateState-resumen-foco-grosor) solid var(--%NS%dialogo-peticion-resumen-foco-color);cursor:pointer}.c-dialogo-peticion__resumen[_ngcontent-%COMP%]:hover{--%NS%dialogo-peticion-privateState-resumen-color: var(--%NS%dialogo-peticion-resumen-color-hover)}.c-dialogo-peticion__resumen[_ngcontent-%COMP%]:focus-visible{--%NS%dialogo-peticion-privateState-resumen-foco-grosor: var( --%NS%dialogo-peticion-resumen-foco-grosor )}.c-dialogo-peticion__vista-previa[_ngcontent-%COMP%]{margin:0;max-height:var(--%NS%dialogo-peticion-alto-vista-previa);padding:var(--%NS%dialogo-peticion-vista-previa-padding);overflow:auto;white-space:pre-wrap;border:var(--%NS%dialogo-peticion-vista-previa-borde-ancho) solid var(--%NS%dialogo-peticion-vista-previa-borde-color);border-radius:var(--%NS%dialogo-peticion-vista-previa-border-radius);background:var(--%NS%dialogo-peticion-vista-previa-fondo);font-family:var(--%NS%dialogo-peticion-vista-previa-font-family);font-size:var(--%NS%dialogo-peticion-vista-previa-font-size);line-height:var(--%NS%dialogo-peticion-vista-previa-line-height);color:var(--%NS%dialogo-peticion-vista-previa-color)}`]})};var Ot=class i{dialog=p(oe$1);open(a,t){let e={contexto:t},n=this.dialog.open(Tt,{data:e,width:a.width??`560px`,maxWidth:a.maxWidth??`94vw`,ariaLabel:a.titulo,autoFocus:`.c-campo-edicion__area`});return iC(n.afterClosed())}static ɵfac=function(t){return new(t||i)};static ɵprov=x({token:i,factory:i.ɵfac,providedIn:`root`})};var ri=`data-sin-robot`;var le=30;function Ue(i){let a=i.getBoundingClientRect();return a.width>0&&a.height>0}function me(i,a=Ue){if(!(i instanceof Element)||i.closest(`[${ri}]`))return null;let t=i.closest(`.c-wireframe`);if(t&&!t.classList.contains(`c-wireframe--mini`))return null;let e=i.closest(`[data-ask]`);for(;e;){if(a(e))return e;e=e.parentElement?.closest(`[data-ask]`)??null}return null}function ce(i,a){return{left:Math.min(a.ancho-le,Math.max(4,i.right-14)),top:Math.min(a.alto-le,Math.max(4,i.top-10))}}function de(i,a=zt){let e=i.split(/[?#]/)[0].replace(/^\//,``).split(`/`)[0],n=e;try{n=decodeURIComponent(e)}catch{}return a.find(r=>r.id===n)?.titulo??`Explorador`}function Ge(i,a){if(i&1){let t=NM();gc(0,`div`,2)(1,`mlt-boton-flotante`,3),Oc(`click`,function(){let n=Tm(t),r=AM();return Mm(r.abrir(n))}),nR(2,`🤖`),bh()()}if(i&2){let t=AM();Rh(`left`,t.posicion()?.left,`px`)(`top`,t.posicion()?.top,`px`)}}var He=250;var At=class i{router=p(Pr);dialogoPeticion=p(Ot);peticion=p(rn);snackBar=p(ss);objetivo=$(null);posicion=ze$1(()=>{let a=this.objetivo();return a?ce(a.getBoundingClientRect(),{ancho:window.innerWidth,alto:window.innerHeight}):null});temporizador;constructor(){du(document,`mouseover`).pipe(Gt()).subscribe(a=>{if(this.cancelarOcultar(),a.target instanceof Element&&a.target.closest(`[${ri}]`))return;let t=me(a.target);t?t!==this.objetivo()&&this.objetivo.set(t):this.temporizador=setTimeout(()=>this.objetivo.set(null),He)}),du(window,`scroll`,{capture:!0}).pipe(Gt()).subscribe(()=>this.objetivo.set(null)),p(ie$2).onDestroy(()=>this.cancelarOcultar())}async abrir(a){this.objetivo.set(null);let t=or(a,de(this.router.url)),e=await this.dialogoPeticion.open({titulo:`Pedir un cambio a Claude`},t);if(e){let n=this.peticion.panel()||`(sin panel)`;this.snackBar.open(`\u{1F916} Enviado a ${n}${e.aviso?` · `+e.aviso:``}`,void 0,{duration:3200})}}cancelarOcultar(){clearTimeout(this.temporizador),this.temporizador=void 0}static ɵfac=function(t){return new(t||i)};static ɵcmp=Bt({type:i,selectors:[[`mlt-robot`]],hostAttrs:[`data-sin-robot`,``,1,`c-robot`],decls:3,vars:1,consts:[[1,`c-robot__sobre`,3,`left`,`top`],[`etiqueta`,`Pedir un cambio a Claude sobre esta vista`,`posicion`,`fija`,3,`click`],[1,`c-robot__sobre`],[`etiqueta`,`Pedir un cambio a Claude sobre esto`,`tamano`,`pequeno`,3,`click`]],template:function(t,e){if(t&1&&(vM(0,Ge,3,4,`div`,0),gc(1,`mlt-boton-flotante`,1),Oc(`click`,function(){return e.abrir(null)}),nR(2,`🤖`),bh()),t&2){let n;EM((n=e.objetivo())?0:-1,n)}},dependencies:[It],styles:[`[_nghost-%COMP%]{--%NS%robot-sobre-z-index: var(--%NS%mlt-sys-z-index-robot)}.c-robot__sobre[_ngcontent-%COMP%]{position:fixed;z-index:var(--%NS%robot-sobre-z-index)}`]})};function We(i,a){i&1&&Nc(0,`mlt-menu-lateral`)}function Ze(i,a){i&1&&Nc(0,`router-outlet`)}function $e(i,a){i&1&&Nc(0,`mlt-robot`)}var he=class i{spec=p(pn);router=p(Pr);robotActivo=Ht(this.router.events.pipe(me$1(a=>a instanceof It$1),Zo(null),V(()=>ie(this.router.routerState.snapshot.root,`robot`)!==!1)),{initialValue:!0});escritorio=Ht(p(Xt).observe(`(min-width: 900px)`).pipe(V(a=>a.matches)),{initialValue:!0});abierto=$(!1);modo=ze$1(()=>this.escritorio()?`side`:`over`);static ɵfac=function(t){return new(t||i)};static ɵcmp=Bt({type:i,selectors:[[`mlt-main-layout`]],decls:11,vars:7,consts:[[3,`menuPulsado`],[1,`c-main-layout`],[3,`closedStart`,`mode`,`opened`],[1,`c-main-layout__menu`,3,`recurso`],[1,`c-main-layout__contenido`],[1,`c-main-layout__pagina`],[3,`recurso`]],template:function(t,e){t&1&&(gc(0,`mlt-cabecera`,0),Oc(`menuPulsado`,function(){return e.abierto.set(!e.abierto())}),bh(),gc(1,`mat-sidenav-container`,1)(2,`mat-sidenav`,2),Oc(`closedStart`,function(){return e.abierto.set(!1)}),gc(3,`mlt-recurso`,3),vM(4,We,1,0,`mlt-menu-lateral`),bh()(),gc(5,`mat-sidenav-content`,4)(6,`main`,5)(7,`mlt-recurso`,6),vM(8,Ze,1,0,`router-outlet`),bh()(),Nc(9,`mlt-pie`),bh()(),vM(10,$e,1,0,`mlt-robot`)),t&2&&(Wv(2),zD(`mode`,e.modo())(`opened`,e.escritorio()||e.abierto()),Wv(),zD(`recurso`,e.spec.recurso),Wv(),EM(e.spec.modelo()?4:-1),Wv(3),zD(`recurso`,e.spec.recurso),Wv(),EM(e.spec.modelo()?8:-1),Wv(2),EM(e.spec.modelo()&&e.robotActivo()?10:-1))},dependencies:[te,ti,St,Pp,Ct,Mt,Dt,Et,At],styles:[`[_nghost-%COMP%]{display:grid;grid-template-rows:auto minmax(0,1fr);height:100%}.c-main-layout__contenido[_ngcontent-%COMP%]{display:flex;flex-direction:column}.c-main-layout__menu[_ngcontent-%COMP%]{display:contents}.c-main-layout__pagina[_ngcontent-%COMP%]{flex:1 0 auto;min-width:0}`]})};export{he as MainLayout};