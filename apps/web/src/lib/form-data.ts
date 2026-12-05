/** Text value of a form field. Files (or a missing field) become an empty string. */
export function formText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value : '';
}

/** All text values of a repeated field, such as a group of checkboxes. */
export function formTexts(formData: FormData, key: string): string[] {
  return formData.getAll(key).filter((value): value is string => typeof value === 'string');
}
