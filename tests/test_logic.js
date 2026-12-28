'use strict'
const {grade,norm,bye,draw,scenes,people}=require('../static/logic')
const assert=require('node:assert/strict')
const pack=require('../courses/coffee.json')
const items=pack.items, byId=Object.fromEntries(items.map(v=>[v.id,v]))
const sugar=items.find(x=>x.en==='sugar')
assert.equal(grade(sugar,1,'I do want sugar.').score,80)
assert(!grade(sugar,1,'I do want sugar.').pass)
assert(grade(sugar,1,"I don't want sugar.").pass)
assert(!grade(sugar,1,"I do not want milk").pass)
assert(!grade(sugar,0,'sugars').pass)
assert(grade(sugar,0,'SUGAR!').pass)
assert(grade(sugar,0,'...').silent)
assert(!grade({en:'cups',key:'cups',example:'Please bring me two cups.'},1,'Please bring me three cups').pass)
assert(grade({en:'cups',key:'cups',example:'Please bring me two cups.'},1,'Please bring me 2 cups').pass)
assert(bye('Thanks. Have a nice day!'))
assert(!bye('How do you say goodbye in French?'))
assert(!bye("That's all, thanks."))
assert.equal(people.length,7)
assert.equal(scenes.length,8)
for(let level=0;level<4;level++){
 for(let n=1;n<=50;n++){
   let ids=draw(items,level,n,{study:{},recent:[]})
   assert.equal(ids.length,n)
   assert.equal(new Set(ids).size,n)
   assert(ids.every(id=>byId[id].levels.includes(level)))
 }
}
for(const v of items){
 assert(grade(v,0,v.en).pass,v.id)
 assert(grade(v,1,v.example).pass,v.id)
}
console.log('PASS: 4 levels x 50 counts, 116 items x 2 stages, negation, number, goodbye and scene rules')
