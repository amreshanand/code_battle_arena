import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SubmissionCodeModal } from '../features/battle/SubmissionCodeModal';

vi.mock('@monaco-editor/react', () => ({
  default: ({
    value,
    language,
    options,
  }: {
    value: string;
    language: string;
    options?: { readOnly?: boolean };
  }) => (
    <div
      data-testid="mock-monaco"
      data-language={language}
      data-readonly={String(options?.readOnly)}
    >
      {value}
    </div>
  ),
}));

describe('SubmissionCodeModal (Milestone C1)', () => {
  const writeText = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(navigator, {
      clipboard: { writeText },
    });
  });

  it('renders read-only Monaco with correct language, metadata, copy action, and Escape close', async () => {
    const onClose = vi.fn();

    render(
      <SubmissionCodeModal
        open
        isLoading={false}
        error={null}
        onClose={onClose}
        submission={{
          submissionId: 'sub_1',
          language: 'CPP17',
          sourceCode: '#include <iostream>\nint main() { return 0; }',
          verdict: 'ACCEPTED',
          executionTimeMs: 14,
          memoryKb: 3840,
          createdAt: '2026-12-29T10:00:00.000Z',
        }}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Submitted source code' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText('C++17')).toBeInTheDocument();
    expect(screen.getByText('14 ms')).toBeInTheDocument();
    expect(screen.getByText('3840 KB')).toBeInTheDocument();

    const editor = await screen.findByTestId('mock-monaco');
    expect(editor).toHaveAttribute('data-language', 'cpp');
    expect(editor).toHaveAttribute('data-readonly', 'true');
    expect(editor).toHaveTextContent('#include <iostream>');

    fireEvent.click(screen.getByRole('button', { name: 'Copy source code' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        '#include <iostream>\nint main() { return 0; }',
      );
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders loading skeleton and friendly error state', () => {
    const { rerender } = render(
      <SubmissionCodeModal
        open
        isLoading
        error={null}
        submission={null}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('Loading source code...')).toBeInTheDocument();

    rerender(
      <SubmissionCodeModal
        open
        isLoading={false}
        error="You can only view your own submitted code"
        submission={null}
        onClose={vi.fn()}
      />,
    );
    expect(
      screen.getByText('Unable to load submission code'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('You can only view your own submitted code'),
    ).toBeInTheDocument();
  });
});
