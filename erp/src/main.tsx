import { createRoot } from 'react-dom/client'
import { Trial } from './trial/Trial'
import './styles.css'
import './usability.css'
import './refresh.css'
import './type.css'
import './mono.css'
import './paper.css'
import './trial/trial.css'

createRoot(document.getElementById('root')!).render(<Trial />)
