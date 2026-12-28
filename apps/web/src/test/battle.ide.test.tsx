import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BattleCommandPalette } from '../features/battle/BattleCommandPalette';
import { OutputPanel } from '../features/battle/OutputPanel';

describe('BattleCommandPalette (Slice 5 IDE 2.0)', () => {
  it('filters commands by search query and executes selected action', () => {
    const onRun = vi.fn();
    const onToggle = vi.fn();
    const onClose = vi.fn();

    render(
      <BattleCommandPalette
        open
        onClose={onClose}
        actions={[
          { id: 'run', label: 'Run Sample Tests', shortcut: '⌘↵', onSelect: onRun },
          {
            id: 'toggle',
            label: 'Collapse Problem Panel',
            shortcut: '⌘B',
            onSelect: onToggle,
          },
        ]}
      />,
    );

    expect(screen.getByText('Run Sample Tests')).toBeInTheDocument();
    expect(screen.getByText('Collapse Problem Panel')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search commands'), {
      target: { value: 'problem' },
    });
    expect(screen.queryByText('Run Sample Tests')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Collapse Problem Panel'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onRun).not.toHaveBeenCalled();
  });

  it('closes on Escape key', () => {
    const onClose = vi.fn();
    render(
      <BattleCommandPalette
        open
        onClose={onClose}
        actions={[{ id: 'run', label: 'Run Sample Tests', onSelect: vi.fn() }]}
      />,
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('OutputPanel Custom Input Execution (Slice 5.1)', () => {
  it('lets users enter custom stdin, run it, view stdout/metrics, and clear output', () => {
    const onRunCustom = vi.fn();
    const onClearCustomResult = vi.fn();

    render(
      <OutputPanel
        activeTab="run"
        onTabChange={vi.fn()}
        runResult={null}
        isRunning={false}
        customResult={{
          status: 'EXECUTED',
          stdout: 'hello world',
          stderr: null,
          compileOutput: null,
          executionTime: 12,
          memoryUsed: 4096,
          errorMessage: null,
        }}
        isRunningCustom={false}
        onRunCustom={onRunCustom}
        onClearCustomResult={onClearCustomResult}
        submissions={[]}
        isSubmitting={false}
        actionError={null}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Custom Input' }));
    fireEvent.change(screen.getByLabelText('Custom stdin input'), {
      target: { value: '5\n1 2 3 4 5' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Run Custom Input' }));
    expect(onRunCustom).toHaveBeenCalledWith('5\n1 2 3 4 5');

    expect(screen.getByText('Custom Run: Executed')).toBeInTheDocument();
    expect(screen.getByText('hello world')).toBeInTheDocument();
    expect(screen.getByText('12 ms')).toBeInTheDocument();
    expect(screen.getByText('4096 KB')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear output' }));
    expect(onClearCustomResult).toHaveBeenCalledTimes(1);
  });
});
