import { computeResumeMatch } from './recruitment.module';

describe('Explainable AI Resume Screening', () => {
  it('scores full skill & experience match highly with human-in-the-loop disclaimer', () => {
    const result = computeResumeMatch(
      ['TypeScript', 'Next.js', 'NestJS', 'PostgreSQL'],
      ['TypeScript', 'Next.js', 'NestJS', 'PostgreSQL', 'Docker'],
      4,
      6,
    );
    expect(result.score).toBeGreaterThanOrEqual(95);
    expect(result.missing).toHaveLength(0);
    expect(result.summary.toLowerCase()).toContain('human reviewer');
  });

  it('identifies missing skills clearly when candidate is partial match', () => {
    const result = computeResumeMatch(
      ['TypeScript', 'Kubernetes', 'Terraform'],
      ['TypeScript', 'React'],
      5,
      2,
    );
    expect(result.matched).toEqual(['TypeScript']);
    expect(result.missing).toEqual(['Kubernetes', 'Terraform']);
    expect(result.score).toBeLessThan(60);
  });
});
