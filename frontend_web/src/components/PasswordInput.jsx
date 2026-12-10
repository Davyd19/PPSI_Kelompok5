import { useState } from 'react';
import Icon from './Icon';

export default function PasswordInput({ id, ...props }) {
  const [visible, setVisible] = useState(false);
  return <span className="password-input"><input {...props} id={id} type={visible ? 'text' : 'password'} /><button type="button" aria-label={visible ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'} aria-pressed={visible} onClick={() => setVisible(value => !value)}><Icon name="eye" size={18} /></button></span>;
}
