import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hero } from './Hero';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
beforeEach(() => push.mockReset());

describe('hero search', () => {
  it('shows the title above an explicitly labelled search field', () => {
    render(<Hero><div>Saved news</div></Hero>);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Project Development for a Sustainable Future');
    expect(screen.getByRole('textbox', { name: 'Ask a question or explore a topic' })).toBeInTheDocument();
  });

  it('puts the cursor in the box when Ask is pressed with nothing typed', () => {
    render(<Hero />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(screen.getByRole('textbox')).toHaveFocus();
    expect(push).not.toHaveBeenCalled();
  });

  // Client, 30 Dec 2026: a plain background with the Enerqa sphere, "very faint", behind the title and search.
  it('draws the seven-band Enerqa planet as decoration only', () => {
    const { container } = render(<Hero />);
    const planet = container.querySelector('svg.home-hero-planet')!;
    expect(planet.querySelectorAll('path')).toHaveLength(7);
    expect(planet).toHaveAttribute('aria-hidden', 'true');
  });

  it('trims and encodes a search, then prevents duplicate submissions', () => {
    render(<Hero />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '  climate & finance  ' } });
    fireEvent.submit(screen.getByRole('search'));
    expect(push).toHaveBeenCalledWith('/search?q=climate%20%26%20finance');
    expect(screen.getByRole('button', { name: 'Searching…' })).toBeDisabled();
    fireEvent.submit(screen.getByRole('search'));
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('submits a suggestion through the same search route', () => {
    render(<Hero />);
    fireEvent.click(screen.getByRole('button', { name: 'Explore renewable-energy feasibility' }));
    expect(push).toHaveBeenCalledWith('/search?q=Explore%20renewable-energy%20feasibility');
  });
});
