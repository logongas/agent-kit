import{O as oe$1,l as Nn,n as Ea,s as L,x as fa}from"./chunk-CyvDRz26.js";import{$n as te$1,Bn as p$1,C as EC,Cn as jc,Cr as zi,Ct as Sw,D as Fc,Dn as kc,Dt as Tr,E as FD,Er as m,Fn as nR,Hn as qD,Ht as Y$1,J as Lt,Jt as Zo,Ln as ns,Lt as Vl,Mn as m6,On as kw,Ot as U$1,Pn as me,Pt as V0,Qn as se$1,Rt as W4,St as Sr,Tr as l,Un as ql,V as K,W as Ki,Wn as qp,X as Mh,Xn as sE,Yn as s5,_ as Cr,an as bh,br as z4,ct as P$1,fr as wt,hr as xe,ir as vM,j as Go,jn as lt,jt as Ul,mn as gc,mt as Qo,nt as Oc,ot as Os,p as Bt$1,q as Lr,qn as rg,qt as Zi,r as AM,rt as Oe,st as Ow,t as $,u as As,ut as Pc,vr as yw,w as EM,wn as je,x as E,xn as j,zn as oi,zt as Wv}from"./main-E43T3LB7.js";var u=class{viewContainerRef;injector;id;role=`dialog`;panelClass=``;hasBackdrop=!0;backdropClass=``;disableClose=!1;closePredicate;width=``;height=``;minWidth;minHeight;maxWidth;maxHeight;positionStrategy;data=null;direction;ariaDescribedBy=null;ariaLabelledBy=null;ariaLabel=null;ariaModal=!1;autoFocus=`first-tabbable`;restoreFocus=!0;scrollStrategy;closeOnNavigation=!0;closeOnDestroy=!0;closeOnOverlayDetachments=!0;disableAnimations=!1;providers;container;templateContext;bindings};var Y=(()=>{class n extends Ul{_elementRef=p$1(se$1);_focusTrapFactory=p$1(fa);_config;_interactivityChecker=p$1(Nn);_ngZone=p$1(K);_focusMonitor=p$1(oe$1);_renderer=p$1(lt);_changeDetectorRef=p$1(Tr);_injector=p$1(Y$1);_platform=p$1(Lr);_document=p$1(j);_portalOutlet;_focusTrapped=new U$1;_focusTrap=null;_elementFocusedBeforeDialogWasOpened=null;_closeInteractionType=null;_ariaLabelledByQueue=[];_isDestroyed=!1;constructor(){super(),this._config=p$1(u,{optional:!0})||new u,this._config.ariaLabelledBy&&this._ariaLabelledByQueue.push(this._config.ariaLabelledBy)}_addAriaLabelledBy(t){this._ariaLabelledByQueue.push(t),this._changeDetectorRef.markForCheck()}_removeAriaLabelledBy(t){let e=this._ariaLabelledByQueue.indexOf(t);e>-1&&(this._ariaLabelledByQueue.splice(e,1),this._changeDetectorRef.markForCheck())}_contentAttached(){this._initializeFocusTrap(),this._captureInitialFocus()}_captureInitialFocus(){this._trapFocus()}ngOnDestroy(){this._focusTrapped.complete(),this._isDestroyed=!0,this._restoreFocus()}attachComponentPortal(t){this._portalOutlet.hasAttached();let e=this._portalOutlet.attachComponentPortal(t);return this._contentAttached(),e}attachTemplatePortal(t){this._portalOutlet.hasAttached();let e=this._portalOutlet.attachTemplatePortal(t);return this._contentAttached(),e}attachDomPortal=t=>{this._portalOutlet.hasAttached();let e=this._portalOutlet.attachDomPortal(t);return this._contentAttached(),e};_recaptureFocus(){this._containsFocus()||this._trapFocus()}_forceFocus(t,e){this._interactivityChecker.isFocusable(t)||(t.tabIndex=-1,this._ngZone.runOutsideAngular(()=>{let i=()=>{o(),r(),t.removeAttribute(`tabindex`)},o=this._renderer.listen(t,`blur`,i),r=this._renderer.listen(t,`mousedown`,i)})),t.focus(e)}_focusByCssSelector(t,e){let i=this._elementRef.nativeElement.querySelector(t);i&&this._forceFocus(i,e)}_trapFocus(t){this._isDestroyed||Cr(()=>{let e=this._elementRef.nativeElement;switch(this._config.autoFocus){case!1:case`dialog`:this._containsFocus()||e.focus(t);break;case!0:case`first-tabbable`:this._focusTrap?.focusInitialElement(t)||this._focusDialogContainer(t);break;case`first-heading`:this._focusByCssSelector(`h1, h2, h3, h4, h5, h6, [role="heading"]`,t);break;default:this._focusByCssSelector(this._config.autoFocus,t)}this._focusTrapped.next()},{injector:this._injector})}_restoreFocus(){let t=this._config.restoreFocus,e=null;if(typeof t==`string`?e=this._document.querySelector(t):typeof t==`boolean`?e=t?this._elementFocusedBeforeDialogWasOpened:null:t&&(e=t),this._config.restoreFocus&&e&&typeof e.focus==`function`){let i=W4(),o=this._elementRef.nativeElement;(!i||i===this._document.body||i===o||o.contains(i))&&(this._focusMonitor?(this._focusMonitor.focusVia(e,this._closeInteractionType),this._closeInteractionType=null):e.focus())}this._focusTrap&&this._focusTrap.destroy()}_focusDialogContainer(t){this._elementRef.nativeElement.focus?.(t)}_containsFocus(){let t=this._elementRef.nativeElement,e=W4();return t===e||t.contains(e)}_initializeFocusTrap(){this._platform.isBrowser&&(this._focusTrap=this._focusTrapFactory.create(this._elementRef.nativeElement),this._document&&(this._elementFocusedBeforeDialogWasOpened=W4()))}static ɵfac=function(e){return new(e||n)};static ɵcmp=(function(){function t(e,i){}return Bt$1({type:n,selectors:[[`cdk-dialog-container`]],viewQuery:function(i,o){if(i&1&&Mh(s5,7),i&2){let r;Fc(r=jc())&&(o._portalOutlet=r.first)}},hostAttrs:[`tabindex`,`-1`,1,`cdk-dialog-container`],hostVars:6,hostBindings:function(i,o){i&2&&Sr(`id`,o._config.id||null)(`role`,o._config.role)(`aria-modal`,o._config.ariaModal)(`aria-labelledby`,o._config.ariaLabel?null:o._ariaLabelledByQueue[0])(`aria-label`,o._config.ariaLabel)(`aria-describedby`,o._config.ariaDescribedBy||null)},features:[Zi],decls:1,vars:0,consts:[[`cdkPortalOutlet`,``]],template:function(i,o){i&1&&FD(0,t,0,0,`ng-template`,0)},dependencies:[s5],styles:[`.cdk-dialog-container {
  display: block;
  width: 100%;
  height: 100%;
  min-height: inherit;
  max-height: inherit;
}
`],encapsulation:2,changeDetection:1})})()}return n})();var p=class{overlayRef;config;componentInstance=null;componentRef=null;containerInstance;disableClose;closed=new U$1;backdropClick;keydownEvents;outsidePointerEvents;id;_detachSubscription;constructor(a,t){this.overlayRef=a,this.config=t,this.disableClose=t.disableClose,this.backdropClick=a.backdropClick(),this.keydownEvents=a.keydownEvents(),this.outsidePointerEvents=a.outsidePointerEvents(),this.id=t.id,this.keydownEvents.subscribe(e=>{e.keyCode===27&&!this.disableClose&&!yw(e)&&(e.preventDefault(),this.close(void 0,{focusOrigin:`keyboard`}))}),this.backdropClick.subscribe(()=>{!this.disableClose&&this._canClose()?this.close(void 0,{focusOrigin:`mouse`}):this.containerInstance._recaptureFocus?.()}),this._detachSubscription=a.detachments().subscribe(()=>{t.closeOnOverlayDetachments!==!1&&this.close()})}close(a,t){if(this._canClose(a)){let e=this.closed;this.containerInstance._closeInteractionType=t?.focusOrigin||`program`,this._detachSubscription.unsubscribe(),this.overlayRef.dispose(),e.next(a),e.complete(),this.componentInstance=this.containerInstance=null}}updatePosition(){return this.overlayRef.updatePosition(),this}updateSize(a=``,t=``){return this.overlayRef.updateSize({width:a,height:t}),this}addPanelClass(a){return this.overlayRef.addPanelClass(a),this}removePanelClass(a){return this.overlayRef.removePanelClass(a),this}_canClose(a){let t=this.config;return!!this.containerInstance&&(!t.closePredicate||t.closePredicate(a,t,this.componentInstance))}};var $t=new E(`DialogScrollStrategy`,{providedIn:`root`,factory:()=>{let n=p$1(Y$1);return()=>Sw(n)}});var Zt=new E(`DialogData`);var Kt=new E(`DefaultDialogConfig`);function Xt(n){let a=$(n),t=new te$1;return{valueSignal:a,get value(){return a()},change:t,ngOnDestroy(){t.complete()}}}var Pt=(()=>{class n{_injector=p$1(Y$1);_defaultOptions=p$1(Kt,{optional:!0});_parentDialog=p$1(n,{optional:!0,skipSelf:!0});_overlayContainer=p$1(Ow);_idGenerator=p$1(Vl);_openDialogsAtThisLevel=[];_afterAllClosedAtThisLevel=new U$1;_afterOpenedAtThisLevel=new U$1;_ariaHiddenElements=/* @__PURE__ */ new Map;_scrollStrategy=p$1($t);get openDialogs(){return this._parentDialog?this._parentDialog.openDialogs:this._openDialogsAtThisLevel}get afterOpened(){return this._parentDialog?this._parentDialog.afterOpened:this._afterOpenedAtThisLevel}afterAllClosed=oi(()=>this.openDialogs.length?this._getAfterAllClosed():this._getAfterAllClosed().pipe(Zo(void 0)));open(t,e){let i=this._defaultOptions||new u;e=l(l({},i),e),e.id=e.id||this._idGenerator.getId(`cdk-dialog-`),e.id&&this.getDialogById(e.id);let o=this._getOverlayConfig(e),r=rg(this._injector,o),s=new p(r,e),d=this._attachContainer(r,s,e);if(s.containerInstance=d,!this.openDialogs.length){let j=this._overlayContainer.getContainerElement();d._focusTrapped?d._focusTrapped.pipe(je(1)).subscribe(()=>{this._hideNonDialogContentFromAssistiveTechnology(j)}):this._hideNonDialogContentFromAssistiveTechnology(j)}return this._attachDialogContent(t,s,d,e),this.openDialogs.push(s),s.closed.subscribe(()=>this._removeOpenDialog(s,!0)),this.afterOpened.next(s),s}closeAll(){U(this.openDialogs,t=>t.close())}getDialogById(t){return this.openDialogs.find(e=>e.id===t)}ngOnDestroy(){U(this._openDialogsAtThisLevel,t=>{t.config.closeOnDestroy===!1&&this._removeOpenDialog(t,!1)}),U(this._openDialogsAtThisLevel,t=>t.close()),this._afterAllClosedAtThisLevel.complete(),this._afterOpenedAtThisLevel.complete(),this._openDialogsAtThisLevel=[]}_getOverlayConfig(t){let e=new Os({positionStrategy:t.positionStrategy||kw().centerHorizontally().centerVertically(),scrollStrategy:t.scrollStrategy||this._scrollStrategy(),panelClass:t.panelClass,hasBackdrop:t.hasBackdrop,direction:t.direction,minWidth:t.minWidth,minHeight:t.minHeight,maxWidth:t.maxWidth,maxHeight:t.maxHeight,width:t.width,height:t.height,disposeOnNavigation:t.closeOnNavigation,disableAnimations:t.disableAnimations});return t.backdropClass&&(e.backdropClass=t.backdropClass),e}_attachContainer(t,e,i){let o=i.injector||i.viewContainerRef?.injector,r=[{provide:u,useValue:i},{provide:p,useValue:e},{provide:ql,useValue:t}],s;i.container?typeof i.container==`function`?s=i.container:(s=i.container.type,r.push(...i.container.providers(i))):s=Y;let d=new qp(s,i.viewContainerRef,Y$1.create({parent:o||this._injector,providers:r}));return t.attach(d).instance}_attachDialogContent(t,e,i,o){if(t instanceof Lt){let r=this._createInjector(o,e,i,void 0),s={$implicit:o.data,dialogRef:e};o.templateContext&&(s=l(l({},s),typeof o.templateContext==`function`?o.templateContext():o.templateContext)),i.attachTemplatePortal(new As(t,null,s,r))}else{let r=this._createInjector(o,e,i,this._injector),s=i.attachComponentPortal(new qp(t,o.viewContainerRef,r,null,o.bindings));e.componentRef=s,e.componentInstance=s.instance}}_createInjector(t,e,i,o){let r=t.injector||t.viewContainerRef?.injector,s=[{provide:Zt,useValue:t.data},{provide:p,useValue:e}];return t.providers&&(typeof t.providers==`function`?s.push(...t.providers(e,t,i)):s.push(...t.providers)),t.direction&&(!r||!r.get(Go,null,{optional:!0}))&&s.push({provide:Go,useValue:Xt(t.direction)}),Y$1.create({parent:r||o,providers:s})}_removeOpenDialog(t,e){let i=this.openDialogs.indexOf(t);i>-1&&(this.openDialogs.splice(i,1),this.openDialogs.length||(this._ariaHiddenElements.forEach((o,r)=>{o?r.setAttribute(`aria-hidden`,o):r.removeAttribute(`aria-hidden`)}),this._ariaHiddenElements.clear(),e&&this._getAfterAllClosed().next()))}_hideNonDialogContentFromAssistiveTechnology(t){let e=t;if(!e.parentElement){let i=z4(t)?.host;i&&(e=i)}if(e.parentElement){let i=e.parentElement.children;for(let o=i.length-1;o>-1;o--){let r=i[o];r!==e&&r.nodeName!==`SCRIPT`&&r.nodeName!==`STYLE`&&!r.hasAttribute(`aria-live`)&&!r.hasAttribute(`popover`)&&(this._ariaHiddenElements.set(r,r.getAttribute(`aria-hidden`)),r.setAttribute(`aria-hidden`,`true`))}}}_getAfterAllClosed(){let t=this._parentDialog;return t?t._getAfterAllClosed():this._afterAllClosedAtThisLevel}static ɵfac=function(e){return new(e||n)};static ɵprov=P$1({token:n,factory:n.ɵfac})}return n})();function U(n,a){let t=n.length;for(;t--;)a(n[t])}var R=class{viewContainerRef;injector;id;role=`dialog`;panelClass=``;hasBackdrop=!0;backdropClass=``;disableClose=!1;closePredicate;width=``;height=``;minWidth;minHeight;maxWidth;maxHeight;position;data=null;direction;ariaDescribedBy=null;ariaLabelledBy=null;ariaLabel=null;ariaModal=!1;autoFocus=`first-tabbable`;restoreFocus=!0;delayFocusTrap=!0;scrollStrategy;closeOnNavigation=!0;enterAnimationDuration;exitAnimationDuration;bindings};var F=`mdc-dialog--open`;var Rt=`mdc-dialog--opening`;var Bt=`mdc-dialog--closing`;var Jt=150;var te=75;var ee=(()=>{class n extends Y{_animationStateChanged=new te$1;_animationsEnabled=!L();_actionSectionCount=0;_hostElement=this._elementRef.nativeElement;_enterAnimationDuration=this._animationsEnabled?zt(this._config.enterAnimationDuration)??Jt:0;_exitAnimationDuration=this._animationsEnabled?zt(this._config.exitAnimationDuration)??te:0;_animationTimer=null;_contentAttached(){super._contentAttached(),this._startOpenAnimation()}_startOpenAnimation(){this._animationStateChanged.emit({state:`opening`,totalTime:this._enterAnimationDuration}),this._animationsEnabled?(this._hostElement.style.setProperty(jt,`${this._enterAnimationDuration}ms`),this._requestAnimationFrame(()=>this._hostElement.classList.add(Rt,F)),this._waitForAnimationToComplete(this._enterAnimationDuration,this._finishDialogOpen)):(this._hostElement.classList.add(F),Promise.resolve().then(()=>this._finishDialogOpen()))}_startExitAnimation(){if(this._animationStateChanged.emit({state:`closing`,totalTime:this._exitAnimationDuration}),!this._animationsEnabled){this._hostElement.classList.remove(F),Promise.resolve().then(()=>this._finishDialogClose());return}this._hostElement.style.setProperty(jt,`${this._exitAnimationDuration}ms`),this._requestAnimationFrame(()=>{let t=this._hostElement.classList;t.remove(F),t.add(Bt)}),this._waitForAnimationToComplete(this._exitAnimationDuration,this._finishDialogClose)}_updateActionSectionCount(t){this._actionSectionCount+=t,this._changeDetectorRef.markForCheck()}_finishDialogOpen=()=>{this._clearAnimationClasses(),this._openAnimationDone(this._enterAnimationDuration)};_finishDialogClose=()=>{this._clearAnimationClasses(),this._animationStateChanged.emit({state:`closed`,totalTime:this._exitAnimationDuration})};_clearAnimationClasses(){this._hostElement.classList.remove(Rt,Bt)}_waitForAnimationToComplete(t,e){this._animationTimer!==null&&clearTimeout(this._animationTimer),this._animationTimer=setTimeout(e,t)}_requestAnimationFrame(t){this._ngZone.runOutsideAngular(()=>{typeof requestAnimationFrame==`function`?requestAnimationFrame(t):t()})}_captureInitialFocus(){this._config.delayFocusTrap||this._trapFocus()}_openAnimationDone(t){this._config.delayFocusTrap&&this._trapFocus(),this._animationStateChanged.next({state:`opened`,totalTime:t})}ngOnDestroy(){super.ngOnDestroy(),this._animationTimer!==null&&clearTimeout(this._animationTimer)}attachComponentPortal(t){let e=super.attachComponentPortal(t);return e.location.nativeElement.classList.add(`mat-mdc-dialog-component-host`),e}static ɵfac=(()=>{let t;return function(i){return(t||(t=zi(n)))(i||n)}})();static ɵcmp=(function(){function t(e,i){}return Bt$1({type:n,selectors:[[`mat-dialog-container`]],hostAttrs:[`tabindex`,`-1`,1,`mat-mdc-dialog-container`,`mdc-dialog`],hostVars:10,hostBindings:function(i,o){i&2&&(qD(`id`,o._config.id),Sr(`aria-modal`,o._config.ariaModal)(`role`,o._config.role)(`aria-labelledby`,o._config.ariaLabel?null:o._ariaLabelledByQueue[0])(`aria-label`,o._config.ariaLabel)(`aria-describedby`,o._config.ariaDescribedBy||null),Ki(`_mat-animation-noopable`,!o._animationsEnabled)(`mat-mdc-dialog-container-with-actions`,o._actionSectionCount>0))},features:[Zi],decls:3,vars:0,consts:[[1,`mat-mdc-dialog-inner-container`,`mdc-dialog__container`],[1,`mat-mdc-dialog-surface`,`mdc-dialog__surface`],[`cdkPortalOutlet`,``]],template:function(i,o){i&1&&(gc(0,`div`,0)(1,`div`,1),FD(2,t,0,0,`ng-template`,2),bh()())},dependencies:[s5],styles:[`.mat-mdc-dialog-container {
  width: 100%;
  height: 100%;
  display: block;
  box-sizing: border-box;
  max-height: inherit;
  min-height: inherit;
  min-width: inherit;
  max-width: inherit;
  outline: 0;
}

.cdk-overlay-pane.mat-mdc-dialog-panel {
  max-width: var(--%NS%mat-dialog-container-max-width, 560px);
  min-width: var(--%NS%mat-dialog-container-min-width, 280px);
}
@media (max-width: 599px) {
  .cdk-overlay-pane.mat-mdc-dialog-panel {
    max-width: var(--%NS%mat-dialog-container-small-max-width, calc(100vw - 32px));
  }
}

.mat-mdc-dialog-inner-container {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-around;
  box-sizing: border-box;
  height: 100%;
  opacity: 0;
  transition: opacity linear var(--%NS%mat-dialog-transition-duration, 0ms);
  max-height: inherit;
  min-height: inherit;
  min-width: inherit;
  max-width: inherit;
}
.mdc-dialog--closing .mat-mdc-dialog-inner-container {
  transition: opacity 75ms linear;
  transform: none;
}
.mdc-dialog--open .mat-mdc-dialog-inner-container {
  opacity: 1;
}
._mat-animation-noopable .mat-mdc-dialog-inner-container {
  transition: none;
}

.mat-mdc-dialog-surface {
  display: flex;
  flex-direction: column;
  flex-grow: 0;
  flex-shrink: 0;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  position: relative;
  overflow-y: auto;
  outline: 0;
  transform: scale(0.8);
  transition: transform var(--%NS%mat-dialog-transition-duration, 0ms) cubic-bezier(0, 0, 0.2, 1);
  max-height: inherit;
  min-height: inherit;
  min-width: inherit;
  max-width: inherit;
  box-shadow: var(--%NS%mat-dialog-container-elevation-shadow, none);
  border-radius: var(--%NS%mat-dialog-container-shape, var(--%NS%mat-sys-corner-extra-large, 4px));
  background-color: var(--%NS%mat-dialog-container-color, var(--%NS%mat-sys-surface, white));
}
[dir=rtl] .mat-mdc-dialog-surface {
  text-align: right;
}
.mdc-dialog--open .mat-mdc-dialog-surface, .mdc-dialog--closing .mat-mdc-dialog-surface {
  transform: none;
}
._mat-animation-noopable .mat-mdc-dialog-surface {
  transition: none;
}
.mat-mdc-dialog-surface::before {
  position: absolute;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  top: 0;
  left: 0;
  border: 2px solid transparent;
  border-radius: inherit;
  content: "";
  pointer-events: none;
}

.mat-mdc-dialog-title {
  display: block;
  position: relative;
  flex-shrink: 0;
  box-sizing: border-box;
  margin: 0 0 1px;
  padding: var(--%NS%mat-dialog-headline-padding, 6px 24px 13px);
}
.mat-mdc-dialog-title::before {
  display: inline-block;
  width: 0;
  height: 40px;
  content: "";
  vertical-align: 0;
}
[dir=rtl] .mat-mdc-dialog-title {
  text-align: right;
}
.mat-mdc-dialog-container .mat-mdc-dialog-title {
  color: var(--%NS%mat-dialog-subhead-color, var(--%NS%mat-sys-on-surface, rgba(0, 0, 0, 0.87)));
  font-family: var(--%NS%mat-dialog-subhead-font, var(--%NS%mat-sys-headline-small-font, inherit));
  line-height: var(--%NS%mat-dialog-subhead-line-height, var(--%NS%mat-sys-headline-small-line-height, 1.5rem));
  font-size: var(--%NS%mat-dialog-subhead-size, var(--%NS%mat-sys-headline-small-size, 1rem));
  font-weight: var(--%NS%mat-dialog-subhead-weight, var(--%NS%mat-sys-headline-small-weight, 400));
  letter-spacing: var(--%NS%mat-dialog-subhead-tracking, var(--%NS%mat-sys-headline-small-tracking, 0.03125em));
}

.mat-mdc-dialog-content {
  display: block;
  flex-grow: 1;
  box-sizing: border-box;
  margin: 0;
  overflow: auto;
  max-height: 65vh;
}
.mat-mdc-dialog-content > :first-child {
  margin-top: 0;
}
.mat-mdc-dialog-content > :last-child {
  margin-bottom: 0;
}
.mat-mdc-dialog-container .mat-mdc-dialog-content {
  color: var(--%NS%mat-dialog-supporting-text-color, var(--%NS%mat-sys-on-surface-variant, rgba(0, 0, 0, 0.6)));
  font-family: var(--%NS%mat-dialog-supporting-text-font, var(--%NS%mat-sys-body-medium-font, inherit));
  line-height: var(--%NS%mat-dialog-supporting-text-line-height, var(--%NS%mat-sys-body-medium-line-height, 1.5rem));
  font-size: var(--%NS%mat-dialog-supporting-text-size, var(--%NS%mat-sys-body-medium-size, 1rem));
  font-weight: var(--%NS%mat-dialog-supporting-text-weight, var(--%NS%mat-sys-body-medium-weight, 400));
  letter-spacing: var(--%NS%mat-dialog-supporting-text-tracking, var(--%NS%mat-sys-body-medium-tracking, 0.03125em));
}
.mat-mdc-dialog-container .mat-mdc-dialog-content {
  padding: var(--%NS%mat-dialog-content-padding, 20px 24px);
}
.mat-mdc-dialog-container-with-actions .mat-mdc-dialog-content {
  padding: var(--%NS%mat-dialog-with-actions-content-padding, 20px 24px 0);
}
.mat-mdc-dialog-container .mat-mdc-dialog-title + .mat-mdc-dialog-content {
  padding-top: 0;
}

.mat-mdc-dialog-actions {
  display: flex;
  position: relative;
  flex-shrink: 0;
  flex-wrap: wrap;
  align-items: center;
  box-sizing: border-box;
  min-height: 52px;
  margin: 0;
  border-top: 1px solid transparent;
  padding: var(--%NS%mat-dialog-actions-padding, 16px 24px);
  justify-content: var(--%NS%mat-dialog-actions-alignment, flex-end);
}
@media (forced-colors: active) {
  .mat-mdc-dialog-actions {
    border-top-color: CanvasText;
  }
}
.mat-mdc-dialog-actions.mat-mdc-dialog-actions-align-start, .mat-mdc-dialog-actions[align=start] {
  justify-content: start;
}
.mat-mdc-dialog-actions.mat-mdc-dialog-actions-align-center, .mat-mdc-dialog-actions[align=center] {
  justify-content: center;
}
.mat-mdc-dialog-actions.mat-mdc-dialog-actions-align-end, .mat-mdc-dialog-actions[align=end] {
  justify-content: flex-end;
}
.mat-mdc-dialog-actions .mat-button-base + .mat-button-base,
.mat-mdc-dialog-actions .mat-mdc-button-base + .mat-mdc-button-base {
  margin-left: 8px;
}
[dir=rtl] .mat-mdc-dialog-actions .mat-button-base + .mat-button-base,
[dir=rtl] .mat-mdc-dialog-actions .mat-mdc-button-base + .mat-mdc-button-base {
  margin-left: 0;
  margin-right: 8px;
}

.mat-mdc-dialog-component-host {
  display: contents;
}
`],encapsulation:2,changeDetection:1})})()}return n})();var jt=`--mat-dialog-transition-duration`;function zt(n){return n==null?null:typeof n==`number`?n:n.endsWith(`ms`)?V0(n.substring(0,n.length-2)):n.endsWith(`s`)?V0(n.substring(0,n.length-1))*1e3:n===`0`?0:null}var P=(function(n){return n[n.OPEN=0]=`OPEN`,n[n.CLOSING=1]=`CLOSING`,n[n.CLOSED=2]=`CLOSED`,n})(P||{});var B=class{_ref;_config;_containerInstance;componentInstance;componentRef=null;disableClose;id;_afterOpened=new Qo(1);_beforeClosed=new Qo(1);_result;_closeFallbackTimeout;_state=P.OPEN;_closeInteractionType;constructor(a,t,e){this._ref=a,this._config=t,this._containerInstance=e,this.disableClose=t.disableClose,this.id=a.id,a.addPanelClass(`mat-mdc-dialog-panel`),e._animationStateChanged.pipe(me(i=>i.state===`opened`),je(1)).subscribe(()=>{this._afterOpened.next(),this._afterOpened.complete()}),e._animationStateChanged.pipe(me(i=>i.state===`closed`),je(1)).subscribe(()=>{clearTimeout(this._closeFallbackTimeout),this._finishDialogClose()}),a.overlayRef.detachments().subscribe(()=>{this._beforeClosed.next(this._result),this._beforeClosed.complete(),this._finishDialogClose()}),EC(this.backdropClick(),this.keydownEvents().pipe(me(i=>i.keyCode===27&&!this.disableClose&&!yw(i)))).subscribe(i=>{this.disableClose||(i.preventDefault(),Vt(this,i.type===`keydown`?`keyboard`:`mouse`))})}close(a){let t=this._config.closePredicate;t&&!t(a,this._config,this.componentInstance)||(this._result=a,this._containerInstance._animationStateChanged.pipe(me(e=>e.state===`closing`),je(1)).subscribe(e=>{this._beforeClosed.next(a),this._beforeClosed.complete(),this._ref.overlayRef.detachBackdrop(),this._closeFallbackTimeout=setTimeout(()=>this._finishDialogClose(),e.totalTime+100)}),this._state=P.CLOSING,this._containerInstance._startExitAnimation())}afterOpened(){return this._afterOpened}afterClosed(){return this._ref.closed}beforeClosed(){return this._beforeClosed}backdropClick(){return this._ref.backdropClick}keydownEvents(){return this._ref.keydownEvents}updatePosition(a){let t=this._ref.config.positionStrategy;return a&&(a.left||a.right)?a.left?t.left(a.left):t.right(a.right):t.centerHorizontally(),a&&(a.top||a.bottom)?a.top?t.top(a.top):t.bottom(a.bottom):t.centerVertically(),this._ref.updatePosition(),this}updateSize(a=``,t=``){return this._ref.updateSize(a,t),this}addPanelClass(a){return this._ref.addPanelClass(a),this}removePanelClass(a){return this._ref.removePanelClass(a),this}getState(){return this._state}_finishDialogClose(){this._state=P.CLOSED,this._ref.close(this._result,{focusOrigin:this._closeInteractionType}),this.componentInstance=null}};function Vt(n,a,t){return n._closeInteractionType=a,n.close(t)}var ie=new E(`MatMdcDialogData`);var ne=new E(`mat-mdc-dialog-default-options`);var ae=new E(`mat-mdc-dialog-scroll-strategy`,{providedIn:`root`,factory:()=>{let n=p$1(Y$1);return()=>Sw(n)}});var oe=(()=>{class n{_defaultOptions=p$1(ne,{optional:!0});_scrollStrategy=p$1(ae);_parentDialog=p$1(n,{optional:!0,skipSelf:!0});_idGenerator=p$1(Vl);_injector=p$1(Y$1);_dialog=p$1(Pt);_animationsDisabled=L();_openDialogsAtThisLevel=[];_afterAllClosedAtThisLevel=new U$1;_afterOpenedAtThisLevel=new U$1;dialogConfigClass=R;_dialogRefConstructor;_dialogContainerType;_dialogDataToken;get openDialogs(){return this._parentDialog?this._parentDialog.openDialogs:this._openDialogsAtThisLevel}get afterOpened(){return this._parentDialog?this._parentDialog.afterOpened:this._afterOpenedAtThisLevel}_getAfterAllClosed(){let t=this._parentDialog;return t?t._getAfterAllClosed():this._afterAllClosedAtThisLevel}afterAllClosed=oi(()=>this.openDialogs.length?this._getAfterAllClosed():this._getAfterAllClosed().pipe(Zo(void 0)));constructor(){this._dialogRefConstructor=B,this._dialogContainerType=ee,this._dialogDataToken=ie}open(t,e){let i;e=l(l({},this._defaultOptions||new R),e),e.id=e.id||this._idGenerator.getId(`mat-mdc-dialog-`),e.scrollStrategy=e.scrollStrategy||this._scrollStrategy();let o=this._dialog.open(t,m(l({},e),{positionStrategy:kw(this._injector).centerHorizontally().centerVertically(),disableClose:!0,closePredicate:void 0,closeOnDestroy:!1,closeOnOverlayDetachments:!1,disableAnimations:this._animationsDisabled||e.enterAnimationDuration?.toLocaleString()===`0`||e.exitAnimationDuration?.toString()===`0`,container:{type:this._dialogContainerType,providers:()=>[{provide:this.dialogConfigClass,useValue:e},{provide:u,useValue:e}]},templateContext:()=>({dialogRef:i}),providers:(r,s,d)=>(i=new this._dialogRefConstructor(r,e,d),i.updatePosition(e?.position),[{provide:this._dialogContainerType,useValue:d},{provide:this._dialogDataToken,useValue:s.data},{provide:this._dialogRefConstructor,useValue:i},{provide:p,useValue:null}])}));return i.componentRef=o.componentRef,i.componentInstance=o.componentInstance,this.openDialogs.push(i),this.afterOpened.next(i),i.afterClosed().subscribe(()=>{let r=this.openDialogs.indexOf(i);r>-1&&(this.openDialogs.splice(r,1),this.openDialogs.length||this._getAfterAllClosed().next())}),i}closeAll(){this._closeDialogs(this.openDialogs)}getDialogById(t){return this.openDialogs.find(e=>e.id===t)}ngOnDestroy(){this._closeDialogs(this._openDialogsAtThisLevel),this._afterAllClosedAtThisLevel.complete(),this._afterOpenedAtThisLevel.complete()}_closeDialogs(t){let e=t.length;for(;e--;)t[e].close()}static ɵfac=function(e){return new(e||n)};static ɵprov=P$1({token:n,factory:n.ɵfac})}return n})();var Ht=(()=>{class n{dialogRef=p$1(B,{optional:!0});_elementRef=p$1(se$1);_dialog=p$1(oe);ariaLabel;type=`button`;dialogResult;_matDialogClose;ngOnInit(){this.dialogRef||(this.dialogRef=re(this._elementRef,this._dialog.openDialogs))}ngOnChanges(t){let e=t._matDialogClose;e&&(this.dialogResult=e.currentValue)}_onButtonClick(t){this._elementRef.nativeElement.getAttribute(`aria-disabled`)!==`true`&&Vt(this.dialogRef,t.screenX===0&&t.screenY===0?`keyboard`:`mouse`,this.dialogResult)}static ɵfac=function(e){return new(e||n)};static ɵdir=xe({type:n,selectors:[[``,`mat-dialog-close`,``],[``,`matDialogClose`,``]],hostVars:2,hostBindings:function(e,i){e&1&&Oc(`click`,function(r){return i._onButtonClick(r)}),e&2&&Sr(`aria-label`,i.ariaLabel||null)(`type`,i.type)},inputs:{ariaLabel:[0,`aria-label`,`ariaLabel`],type:`type`,dialogResult:[0,`mat-dialog-close`,`dialogResult`],_matDialogClose:[0,`matDialogClose`,`_matDialogClose`]},exportAs:[`matDialogClose`],features:[wt]})}return n})();function re(n,a){let t=n.nativeElement.parentElement;for(;t&&!t.classList.contains(`mat-mdc-dialog-container`);)t=t.parentElement;return t?a.find(e=>e.id===t.id):null}var le=[`*`];function se(n,a){if(n&1&&(gc(0,`header`,0)(1,`h2`,2),nR(2),bh(),gc(3,`button`,3)(4,`mat-icon`),nR(5,`close`),bh()()()),n&2){let t=AM();Wv(2),sE(t.titulo())}}var Gt=class n{titulo=ns.required();sinCabecera=ns(!1,{transform:Oe});static ɵfac=function(t){return new(t||n)};static ɵcmp=Bt$1({type:n,selectors:[[`mlt-dialogo`]],hostAttrs:[1,`c-dialogo`],inputs:{titulo:[1,`titulo`],sinCabecera:[1,`sinCabecera`]},ngContentSelectors:le,decls:3,vars:1,consts:[[1,`c-dialogo__cabecera`],[1,`c-dialogo__contenido`],[1,`c-dialogo__titulo`],[`matIconButton`,``,`type`,`button`,`mat-dialog-close`,``,`aria-label`,`Cerrar`]],template:function(t,e){t&1&&(kc(),vM(0,se,6,1,`header`,0),gc(1,`div`,1),Pc(2),bh()),t&2&&EM(e.sinCabecera()?-1:0)},dependencies:[Ht,m6,Ea],styles:[`.c-dialogo{--%NS%dialogo-padding: var(--%NS%mlt-sys-padding-8);--%NS%dialogo-gap: var(--%NS%mlt-sys-margin-7);--%NS%dialogo-cabecera-gap: var(--%NS%mlt-sys-margin-6);--%NS%dialogo-cabecera-padding-bottom: var(--%NS%mlt-sys-padding-6);--%NS%dialogo-cabecera-borde-ancho: var(--%NS%mlt-sys-border-width-fino);--%NS%dialogo-cabecera-borde-color: var(--%NS%mlt-sys-color-pizarra-8);--%NS%dialogo-titulo-margin: 0;--%NS%dialogo-titulo-font-family: var(--%NS%mlt-sys-font-default);--%NS%dialogo-titulo-font-size: var(--%NS%mlt-sys-font-size-8);--%NS%dialogo-titulo-font-weight: var(--%NS%mlt-sys-font-weight-bold);--%NS%dialogo-titulo-line-height: var(--%NS%mlt-sys-line-height-tight);--%NS%dialogo-titulo-color: var(--%NS%mlt-sys-color-gris-1);--%NS%dialogo-contenido-min-height: 0;box-sizing:border-box;display:flex;flex:1;flex-direction:column;gap:var(--%NS%dialogo-gap);min-height:var(--%NS%dialogo-contenido-min-height);padding:var(--%NS%dialogo-padding)}.c-dialogo__cabecera{display:flex;align-items:center;justify-content:space-between;gap:var(--%NS%dialogo-cabecera-gap);padding-bottom:var(--%NS%dialogo-cabecera-padding-bottom);border-bottom:var(--%NS%dialogo-cabecera-borde-ancho) solid var(--%NS%dialogo-cabecera-borde-color)}.c-dialogo__titulo{margin:var(--%NS%dialogo-titulo-margin);font-family:var(--%NS%dialogo-titulo-font-family);font-size:var(--%NS%dialogo-titulo-font-size);font-weight:var(--%NS%dialogo-titulo-font-weight);line-height:var(--%NS%dialogo-titulo-line-height);color:var(--%NS%dialogo-titulo-color);overflow-wrap:anywhere}.c-dialogo__contenido{display:flex;flex:1;flex-direction:column;min-height:var(--%NS%dialogo-contenido-min-height)}
`],encapsulation:2})};export{oe as a,ie as i,Gt as n,Ht as r,B as t};