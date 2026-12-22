// Mallu Imposter word pairs: [secret word, similar word for imposter]
// Imposter gets a related word, so clues sound close but not exact.
const IMPOSTER_WORDS = {
  food: [
    ['Chaya','Kaapi'],['Biriyani','Mandi'],['Dosa','Idli'],['Puttu','Appam'],
    ['Parotta','Chapathi'],['Sambar','Rasam'],['Payasam','Halwa'],['Banana Fry','Uzhunnu Vada'],
    ['Meen Curry','Chicken Curry'],['Kappa','Chakka'],['Pazham','Manga'],['Naranga','Orange'],
    ['Thenga','Chakka'],['Ice Cream','Kulfi'],['Burger','Pizza'],['Noodles','Fried Rice'],
    ['Shawarma','Roll'],['Samosa','Cutlet'],['Jalebi','Laddu'],['Milk','Curd'],
    ['Egg','Chicken'],['Rice','Wheat'],['Sugar','Jaggery'],['Chilli','Pepper'],
  ],
  cinema: [
    ['Premam','Bangalore Days'],['Aadu','Aadu 2'],['Drishyam','Memories'],['Manichitrathazhu','Ezra'],
    ['Kilukkam','Godfather'],['Narasimham','Aaraam Thampuran'],['Romancham','Aavesham'],['Manjummel Boys','Premalu'],
    ['Shaji Pappan','Shammi'],['CID Moosa','Dasan'],['Nagavalli','Malar'],['Sivakaami Devi','Gaandhaari'],
    ['Kattappa','Thangabali'],['Hero','Villain'],['Director','Producer'],['Camera','Light'],
    ['Theatre','OTT'],['Popcorn','Pepsi'],['Interval','Climax'],['Song','Dance'],
    ['Comedy','Horror'],['Poster','Trailer'],['Ticket','Seat'],['Award','Trophy'],
  ],
  kerala: [
    ['Mundu','Saree'],['Onam','Vishu'],['Sadhya','Biriyani'],['Houseboat','Vallam'],
    ['Backwater','Kadam'],['Coconut Tree','Palm Tree'],['Monsoon','Summer'],['Chenda','Mridangam'],
    ['Theyyam','Kathakali'],['Auto Rickshaw','Bus'],['Chayakkada','Hotel'],['Kallu Shop','Bar'],
    ['Munnar','Wayanad'],['Kochi','Kozhikode'],['Thrissur Pooram','Onam'],['Pookalam','Rangoli'],
    ['Kasavu Saree','Set Mundu'],['Banana Leaf','Plate'],['Ferry','Boat'],['Toddy','Juice'],
    ['Elephant','Horse'],['Peacock','Parrot'],['Jackfruit','Mango'],['Rubber Tree','Teak Tree'],
  ],
  veedu: [
    ['Kattil','Sofa'],['Kitchen','Dining Room'],['TV','Fridge'],['Fan','AC'],
    ['Kinar','Bathroom'],['Mirror','Window'],['Door','Gate'],['Chair','Table'],
    ['Bed','Pillow'],['Blanket','Towel'],['Soap','Shampoo'],['Brush','Comb'],
    ['Phone','Laptop'],['Charger','Battery'],['Key','Lock'],['Broom','Mop'],
    ['Bucket','Mug'],['Plate','Glass'],['Spoon','Fork'],['Stove','Oven'],
    ['Curtain','Carpet'],['Clock','Calendar'],['Bag','Box'],['Shoe','Slipper'],
  ],
  yathra: [
    ['Train','Bus'],['Flight','Helicopter'],['Car','Bike'],['Boat','Ship'],
    ['Airport','Railway Station'],['Ticket','Passport'],['Hotel','Resort'],['Beach','Hill Station'],
    ['Map','Compass'],['Camera','Binoculars'],['Suitcase','Backpack'],['Road','Bridge'],
    ['Petrol Pump','Workshop'],['Traffic','Signal'],['Driver','Conductor'],['Window Seat','Aisle Seat'],
    ['Dubai','Qatar'],['London','Paris'],['Village','City'],['Mountain','Waterfall'],
    ['Sunrise','Sunset'],['Tent','Cottage'],['Cycle','Scooter'],['Metro','Tram'],
  ],
};
module.exports = IMPOSTER_WORDS;
