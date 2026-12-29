import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

describe('ConfirmDialog', () => {
  it('renders accessible dialog, handles Escape and backdrop click, and invokes confirm', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <ConfirmDialog
        open
        title="Delete test case?"
        description="This action cannot be undone."
        confirmLabel="Delete"
        variant="danger"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Delete test case?' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText('This action cannot be undone.')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(dialog);
    expect(onCancel).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('prevents closing when isLoading is true', () => {
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        isLoading
        title="Working..."
        description="Please wait."
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />,
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });
});
