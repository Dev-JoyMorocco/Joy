import { ValidatorConstraint, ValidatorConstraintInterface } from 'class-validator';
import { isStoreColor } from './store-colors';

export { normalizeStoreColor, isStoreColor } from './store-colors';

/**
 * Rejects a colour the apps could not render, while accepting every form a
 * client might reasonably send: '#rrggbb', '#rgb', no '#', either case, or one
 * of the legacy palette names.
 */
@ValidatorConstraint({ name: 'isStoreColor', async: false })
export class IsStoreColorConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return isStoreColor(value);
  }

  defaultMessage(): string {
    return 'color must be a hex colour such as #0ea5e9';
  }
}
