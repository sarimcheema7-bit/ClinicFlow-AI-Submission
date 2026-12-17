import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
const b=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
for(const width of [390,1366]){
 const p=await b.newPage({viewport:{width,height:850}})
 p.setDefaultTimeout(4500)
 p.on("pageerror",console.error)
 await p.goto(process.env.BASE||"http://localhost:14100")
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await p.getByRole("button",{name:"Cardiology",exact:true}).click()
 const slot=p.locator(".provider button").first()
 const time=await slot.innerText()
 await slot.click()
 await p.getByText("Patient",{exact:true}).first().click()
 await p.locator('.slots button:not(.soft)').waitFor()
 assert.equal(await p.locator('.slots button:not(.soft)').innerText(),time)
 console.log(width,'appointment time retained')
}
}finally{await b.close()}
