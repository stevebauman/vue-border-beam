import { flushPromises, mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import BorderBeam from '../src/BorderBeam.vue';

const controller = vi.hoisted(() => ({
  update: vi.fn(), setMood: vi.fn(), destroy: vi.fn(),
}));
vi.mock('../src/dither', () => ({ createDither: () => controller }));

it('updates an active dither and releases its canvas when deactivated', async () => {
  const beam = mount(BorderBeam, { props: { look: 'dither' } });
  await vi.dynamicImportSettled();
  await flushPromises();
  expect(beam.find('[data-beam-bloom]').exists()).toBe(false);
  await beam.setProps({ size: 'line', mood: { mood: 'lost', reaction: 0.5 } });
  expect(controller.update).toHaveBeenCalledWith(expect.objectContaining({ size: 'line' }));
  expect(controller.setMood).toHaveBeenCalledWith({ confused: 0.5, frustrated: 0 });
  await beam.setProps({ done: true });
  expect(controller.update).toHaveBeenLastCalledWith(expect.objectContaining({ done: true }));
  await beam.setProps({ done: false });
  expect(controller.update).toHaveBeenLastCalledWith(expect.objectContaining({ done: false }));
  expect(controller.destroy).not.toHaveBeenCalled();
  await beam.setProps({ active: false });
  expect(controller.destroy).toHaveBeenCalledOnce();
  expect(beam.emitted('deactivate')).toHaveLength(1);
  beam.unmount();
});
