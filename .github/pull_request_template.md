## Summary

<!-- What changed and why? Link the assessment or issue. -->

- Assessment / issue:
- Change:

## Risk

- [ ] Touches premium rating, eligibility, claim decision or settlement logic
- [ ] Includes a database migration
- [ ] Changes an API contract

## Verification

- [ ] API build + tests (`npm run build --prefix apps/api && npm test --prefix apps/api`)
- [ ] Web tests + build (`npm test --prefix apps/web && npm run build --prefix apps/web`)
- [ ] Python tests (`python -m pytest services/pricing-analytics`)
- [ ] Added or updated regression tests for the changed behaviour
- [ ] No secrets, real personal data or real identity documents included

## Rule change checklist (rating / eligibility only)

- [ ] New immutable rule version rather than editing an existing version
- [ ] Sample input/output documented
- [ ] Backward compatibility and stored quotes considered
- [ ] Reviewed by an underwriter owner
