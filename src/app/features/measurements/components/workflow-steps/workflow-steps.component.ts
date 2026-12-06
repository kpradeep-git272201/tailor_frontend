import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { WorkflowStep } from '../../utils/measurement-workflow.utils';

/** Vertical progress of an order: Order Placed → … → Delivered, with the time of each step reached. */
@Component({
  selector: 'app-workflow-steps',
  standalone: true,
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="wf-steps" [attr.aria-label]="label()">
      @for (s of steps(); track s.id) {
        <li class="wf-step {{ s.state }}" [attr.data-step]="s.id" [attr.aria-current]="s.state === 'current' ? 'step' : null">
          <span class="wf-dot" aria-hidden="true"></span>
          <span class="wf-text">
            <strong>{{ s.label }}</strong>
            @if (s.at) {
              <span>{{ s.at | date: (s.id === 'visit' || s.id === 'trial' ? 'EEE d MMM, h:mm a' : 'd MMM y, h:mm a') }}</span>
            } @else if (s.state === 'current') {
              <span>In progress</span>
            }
          </span>
        </li>
      }
    </ol>
  `,
  styles: `
    :host { display: block; }
    .wf-steps { list-style: none; margin: 0; padding: 0; }
    .wf-step { position: relative; display: flex; gap: 12px; padding: 0 0 14px; }
    .wf-step:not(:last-child)::before {
      content: ''; position: absolute; left: 6px; top: 16px; bottom: 0; width: 2px; background: var(--app-color-border);
    }
    .wf-step.done:not(:last-child)::before { background: var(--app-color-teal); }
    .wf-dot {
      flex: none; width: 14px; height: 14px; margin-top: 2px; border-radius: 50%;
      border: 2px solid var(--app-color-border); background: var(--app-color-surface); z-index: 1;
    }
    .done .wf-dot { border-color: var(--app-color-teal); background: var(--app-color-teal); }
    .current .wf-dot { border-color: var(--app-color-teal); box-shadow: 0 0 0 4px var(--app-color-teal-tint); }
    .cancelled .wf-dot { border-color: var(--app-color-danger); background: var(--app-color-danger); }
    .wf-text { display: flex; flex-direction: column; gap: 2px; font-size: 13px; color: var(--app-color-text-body); }
    .wf-text strong { font-weight: 600; }
    .upcoming .wf-text strong { color: var(--app-color-text-muted); font-weight: 500; }
    .current .wf-text strong { color: var(--app-color-primary); font-weight: 700; }
    .cancelled .wf-text strong { color: var(--app-color-danger); }
    .wf-text span { font-size: 11.5px; color: var(--app-color-text-muted); }
  `,
})
export class WorkflowStepsComponent {
  public readonly steps = input.required<WorkflowStep[]>();
  public readonly label = input<string>('Order progress');
}
