import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Pagination from './Pagination';

describe('Pagination', () => {
  it('renders the visible range and handles page navigation', () => {
    const onPageChange = vi.fn();
    render(<Pagination page={1} pages={3} total={42} pageSize={10} onPageChange={onPageChange} />);

    expect(screen.getByText('Showing 1–10 of 42')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPageChange).toHaveBeenCalledWith(2);

    fireEvent.click(screen.getByRole('button', { name: '3' }));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it('renders nothing when there are no records', () => {
    const { container } = render(
      <Pagination page={1} pages={0} total={0} pageSize={10} onPageChange={() => {}} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
