/**
 * The small lists fake values are combined from. Mixed, not used one-to-one: 100 first names × 100 last names
 * already give 10,000 different people (and 40,000 emails across the domains), and the anonymizer only falls back
 * to a numbered value once a combination is taken. ASCII only, so names also work in emails and usernames.
 */

export const FIRST_NAMES = [
  "Emma", "Liam", "Olivia", "Noah", "Ava", "Lucas", "Mia", "Ethan", "Sofia", "Hugo",
  "Chloe", "Leo", "Zoe", "Adam", "Lea", "Jules", "Nina", "Oscar", "Alice", "Louis",
  "Clara", "Gabriel", "Ines", "Arthur", "Lina", "Raphael", "Julia", "Nathan", "Elena", "Samuel",
  "Maya", "Victor", "Sarah", "Theo", "Laura", "Paul", "Anna", "Felix", "Rosa", "Max",
  "Amira", "Omar", "Yuki", "Kenji", "Priya", "Arjun", "Mei", "Wei", "Fatima", "Yusuf",
  "Ingrid", "Lars", "Freya", "Sven", "Aisha", "Kofi", "Amara", "Diego", "Lucia", "Mateo",
  "Valentina", "Pablo", "Carmen", "Marco", "Giulia", "Luca", "Chiara", "Pierre", "Margot", "Simon",
  "Eva", "Tom", "Lisa", "Jan", "Hannah", "David", "Rachel", "Daniel", "Grace", "Isaac",
  "Ruby", "Owen", "Ivy", "Caleb", "Nora", "Elias", "Hazel", "Miles", "Iris", "Jonas",
  "Aria", "Milo", "Lena", "Axel", "Selma", "Tariq", "Leila", "Ravi", "Anya", "Igor",
];

export const LAST_NAMES = [
  "Martin", "Bernard", "Dubois", "Moreau", "Laurent", "Garcia", "Muller", "Schmidt", "Weber", "Fischer",
  "Rossi", "Russo", "Bianchi", "Romano", "Silva", "Santos", "Costa", "Pereira", "Lopez", "Torres",
  "Smith", "Johnson", "Brown", "Taylor", "Wilson", "Clarke", "Walker", "Wright", "Hughes", "Turner",
  "Nguyen", "Tran", "Kim", "Park", "Chen", "Wang", "Li", "Tanaka", "Sato", "Suzuki",
  "Patel", "Sharma", "Singh", "Kumar", "Khan", "Ali", "Hassan", "Haddad", "Mansour", "Okafor",
  "Mensah", "Diallo", "Traore", "Kowalski", "Novak", "Horvat", "Popescu", "Ivanov", "Petrov", "Larsen",
  "Hansen", "Nielsen", "Lindqvist", "Berg", "Jansen", "De Vries", "Peeters", "Janssens", "Murphy", "Kelly",
  "Byrne", "Walsh", "Fontaine", "Girard", "Lefebvre", "Mercier", "Blanc", "Faure", "Roux", "Fournier",
  "Keller", "Huber", "Wagner", "Becker", "Hoffmann", "Ortiz", "Ramos", "Navarro", "Molina", "Delgado",
  "Cohen", "Levi", "Ozturk", "Yilmaz", "Demir", "Andersson", "Eriksson", "Virtanen", "Korhonen", "Moretti",
];

/** Common webmail domains, so a fake email reads like a real person's ("emma.martin@gmail.com"). */
export const EMAIL_DOMAINS = ["gmail.com", "hotmail.com", "outlook.com", "yahoo.com"];

export const STREET_NAMES = [
  "Oak", "Maple", "Cedar", "Pine", "Elm", "Willow", "Birch", "Chestnut", "Linden", "Ash",
  "River", "Lake", "Hill", "Meadow", "Garden", "Park", "Station", "Church", "Mill", "Bridge",
  "Harbor", "Orchard", "Forest", "Valley", "Spring", "Sunset", "Highland", "Market", "Castle", "Victoria",
];

export const STREET_TYPES = ["Street", "Avenue", "Road", "Lane", "Boulevard", "Way", "Drive", "Place", "Court", "Square"];

export const CITIES = [
  "Springfield", "Riverton", "Fairview", "Lakewood", "Greenville", "Milford", "Brookfield", "Ashford", "Kingsport", "Westbury",
  "Northam", "Eastwick", "Clearwater", "Oakridge", "Stonebridge", "Bayside", "Elmstead", "Rosewood", "Hillcrest", "Maplewood",
];
