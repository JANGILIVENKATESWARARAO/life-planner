import { Component, computed, inject } from '@angular/core';
import { todayIso } from '../../core/domain/dates';
import { TECHNIQUES, TechniqueId, technique } from '../../core/domain/productivity';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { FocusTimerService } from '../../shared/focus-timer.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';
import { SegmentedComponent } from '../../ui/segmented/segmented.component';
import { ToggleComponent } from '../../ui/toggle/toggle.component';

const RING = 2 * Math.PI * 88;

/**
 * The focus timer: pick a technique, say what you will work on, and start.
 * The ring empties as time passes. Each focus phase is saved to the Focus sessions list.
 */
@Component({
  selector: 'app-focus-block',
  imports: [ButtonComponent, IconComponent, InputComponent, SegmentedComponent, ToggleComponent],
  templateUrl: './focus-block.component.html',
  styleUrl: './focus-block.component.scss',
  host: { class: 'block @container/focus' },
})
export class FocusBlockComponent {
  private readonly store = inject(PlannerStore);
  readonly timer = inject(FocusTimerService);
  private readonly deletion = inject(DeleteConfirmService);
  resetTimer(): void {
    this.deletion.ask('Reset timer?', 'Reset the timer without saving this session?', () => this.timer.reset(), 'Reset');
  }
  readonly techniques = TECHNIQUES.map((t) => ({ value: t.id, label: t.label }));
  readonly ring = RING;

  readonly state = this.timer.state;
  readonly technique = computed(() => technique(this.state().technique));
  readonly idle = computed(() => this.state().status === 'idle');
  readonly running = computed(() => this.state().status === 'running');
  readonly phaseLabel = computed(() => ({ focus: 'Focus', break: 'Short break', long: 'Long break' })[this.state().phase]);
  readonly offset = computed(() => RING * this.timer.progress());
  /** Pomodoro: one dot per round in the cycle of four. */
  readonly rounds = computed(() => {
    const every = this.technique().longEvery;
    if (!every) return [];
    const done = this.state().round % every;
    return Array.from({ length: every }, (_, i) => i < done || (this.state().phase === 'long' && i < every));
  });
  readonly nextFocus = computed(() => this.timer.minutesFor('focus'));
  readonly nextBreak = computed(() => this.timer.minutesFor('break'));

  /** Open tasks for today, to focus on with one tap. */
  readonly tasks = computed(() => {
    const today = todayIso();
    return this.store.records('c-tasks')
      .filter((r) => r.values['date'] === today && !r.values['done'] && String(r.values['title'] ?? '').trim())
      .slice(0, 4)
      .map((r) => ({ id: r.id, title: String(r.values['title']).trim() }));
  });
  readonly last = this.timer.lastSession;
  readonly lastRating = computed(() => {
    const last = this.last();
    const record = last ? this.store.records('c-focus').find((r) => r.id === last.id) : undefined;
    return Number(record?.values['rating']) || 0;
  });
  readonly linkedTaskOpen = computed(() => {
    const last = this.last();
    if (!last?.taskId || !last.completed) return false;
    const task = this.store.records('c-tasks').find((r) => r.id === last.taskId);
    return !!task && !task.values['done'];
  });
  readonly stars = [1, 2, 3, 4, 5];

  setTechnique(id: string): void {
    this.timer.setTechnique(id as TechniqueId);
  }
  setCustomFocus(value: string): void {
    this.timer.setCustom(Number(value), this.state().customBreak);
  }
  setCustomBreak(value: string): void {
    this.timer.setCustom(this.state().customFocus, Number(value));
  }
  pickTask(task: { id: string; title: string }): void {
    this.timer.setIntention(task.title, task.id);
  }
  typeIntention(text: string): void {
    // Typing your own words unlinks the task chip.
    this.timer.setIntention(text, '');
  }
  toggle(): void {
    if (this.running()) this.timer.pause();
    else this.timer.start();
  }
  finishTask(): void {
    const id = this.last()?.taskId;
    if (id) this.store.updateRecord(id, { done: true });
  }
}
