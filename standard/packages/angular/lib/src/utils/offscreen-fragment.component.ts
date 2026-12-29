import {
  Component,
  ViewEncapsulation,
  ChangeDetectionStrategy,
  AfterViewInit,
  OnDestroy,
  ElementRef
} from '@angular/core';

const dummyContainer = typeof document !== 'undefined' ? document.createDocumentFragment() : null;

@Component({
  selector: 'offscreen-fragment',
  template: '<ng-content></ng-content>',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.Default
})
export class OffscreenFragmentComponent implements AfterViewInit, OnDestroy {
  constructor(private element: ElementRef) {
  }

  ngAfterViewInit() {
    if (dummyContainer) {
      dummyContainer.appendChild(this.element.nativeElement)
    }
  }

  ngOnDestroy() {
    // Angular may already have detached the host when destroying the view.
    if (dummyContainer && this.element.nativeElement.parentNode === dummyContainer) {
      dummyContainer.removeChild(this.element.nativeElement)
    }
  }
}
