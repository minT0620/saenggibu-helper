import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

// 자동 새로고침 때 붙인 ?v= 표시를 주소창에서 정리
const url = new URL(location.href)
if (url.searchParams.has('v')) {
  url.searchParams.delete('v')
  history.replaceState(null, '', url)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
