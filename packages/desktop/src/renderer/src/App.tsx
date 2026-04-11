import { useEffect, useState } from 'react'
import { Onboarding } from './Onboarding'
import { Chat } from './Chat'

function App(): React.JSX.Element {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null)

  useEffect(() => {
    window.hubAPI.getSession().then(session => {
      setLoggedIn(session?.loggedIn ?? false)
    })
  }, [])

  if (loggedIn === null) {
    return (
      <div className="h-screen flex items-center justify-center bg-zinc-950 text-zinc-500">
        Loading...
      </div>
    )
  }

  if (!loggedIn) {
    return <Onboarding onComplete={() => setLoggedIn(true)} />
  }

  return <Chat />
}

export default App
